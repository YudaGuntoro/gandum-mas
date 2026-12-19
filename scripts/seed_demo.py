"""Create labelled sample data through the OEE API without deleting existing records.

Run only against the intended demo database. Uses interactive administrator login;
no credentials are written to disk. Re-running skips existing names and plan slots.
"""
import argparse
import datetime as dt
import getpass
import http.cookiejar
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from zoneinfo import ZoneInfo


class Api:
    def __init__(self, base_url, origin, opener=None):
        self.base_url = base_url.rstrip('/')
        self.origin = origin.rstrip('/')
        self.opener = opener or urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(self, method, path, body=None):
        payload = None if body is None else json.dumps(body).encode('utf-8')
        request = urllib.request.Request(self.base_url + path, data=payload, method=method,
            headers={'Content-Type': 'application/json', 'Origin': self.origin, 'X-Requested-With': 'XMLHttpRequest'})
        try:
            with self.opener.open(request, timeout=30) as response:
                data = response.read()
                return json.loads(data) if data else None
        except urllib.error.HTTPError as exc:
            message = exc.read(500).decode('utf-8', errors='replace')
            raise RuntimeError(f'{method} {path}: HTTP {exc.code}: {message}') from exc


def seed(api, today):
    masters = api.call('GET', '/api/oee/masters')
    def get_or_create(key, name, path, body):
        existing = next((item for item in masters[key] if item['name'] == name), None)
        if existing:
            return existing
        item = api.call('POST', path, {'name': name, **body})
        masters[key].append(item)
        return item

    locations = [get_or_create('locations', name, '/api/oee/locations', {}) for name in ('[DEMO] Mixing', '[DEMO] Filling')]
    machines = [get_or_create('machines', name, '/api/oee/machines', {'locationId': locations[i]['id'], 'entityId': f'DEMO-LINE-{i+1}', 'standardSpeedPpm': 60}) for i, name in enumerate(('[DEMO] Line Mixing', '[DEMO] Line Filling'))]
    products = [get_or_create('products', name, '/api/oee/products', {'unit': 'kg', 'idealCycleSeconds': cycle, 'setupMinutes': 60}) for name, cycle in (('[DEMO] Chocolate Compound', 10), ('[DEMO] Chocolate Filling', 12))]
    if not masters['shifts']:
        for name, start, end in (('[DEMO] Shift 1', '06:00', '14:00'), ('[DEMO] Shift 2', '14:00', '22:00')):
            get_or_create('shifts', name, '/api/oee/shifts', {'startTime': start, 'endTime': end, 'breakMinutes': 0})
    shifts = masters['shifts'][:2]
    kinds = [get_or_create('downtimeTypes', name, '/api/oee/downtime-types', {'category': 'UNPLANNED', 'countsForOee': True}) for name in ('[DEMO] Machine breakdown', '[DEMO] Material delay')]
    counts = {'created': 0, 'skipped': 0, 'approved': 0, 'pending': 0, 'draft': 0}
    for offset in range(-6, 8):
        date = today + dt.timedelta(days=offset)
        rows = api.call('GET', f'/api/oee/report?from={date}&to={date}')['rows']
        occupied = {(r['plan']['machineId'], r['plan']['shiftId']) for r in rows}
        for mi, machine in enumerate(machines):
            for si, shift in enumerate(shifts):
                if (machine['id'], shift['id']) in occupied:
                    counts['skipped'] += 1
                    continue
                batch = f'DEMO-{date:%Y%m%d}-{mi+1}-{si+1}'
                plan = api.call('POST', '/api/oee/workflow/plans', {'date': str(date), 'machineId': machine['id'], 'shiftId': shift['id'], 'productId': products[mi]['id'], 'excludedMinutes': 0, 'offProduction': False, 'reason': '[DEMO] Sample production', 'batchNumber': batch, 'lotNumber': batch, 'productionOrder': f'DEMO-POR-{date:%Y%m%d}', 'usePlannedDowntime': True})
                counts['created'] += 1
                if offset > 0:
                    counts['draft'] += 1
                    continue
                # Place a short stop inside the actual shift, without assuming fixed shift times.
                start = dt.datetime.combine(date, dt.time.fromisoformat(shift['startTime'][:5])) + dt.timedelta(minutes=30)
                end = start + dt.timedelta(minutes=15)
                stop = api.call('POST', f"/api/oee/plans/{plan['id']}/downtimes", {'downtimeTypeId': kinds[(mi + si) % len(kinds)]['id'], 'startAt': start.isoformat(), 'endAt': end.isoformat(), 'reason': '[DEMO] Sample downtime', 'machineState': 'STOPPED'})
                api.call('POST', f"/api/oee/downtimes/{stop['id']}/verify")
                api.call('POST', f"/api/oee/plans/{plan['id']}/finish-production")
                total = round(max(float(plan['plannedMinutes']) - 15, 0) * 60 / float(products[mi]['idealCycleSeconds']) * 0.8, 2)
                reject = round(total * 0.02, 2)
                api.call('PUT', f"/api/oee/workflow/quality/{plan['id']}", {'totalCount': total, 'rejects': [{'category': 'BM', 'quantity': reject}] if reject else [], 'notes': '[DEMO] Sample production results'})
                api.call('POST', f"/api/oee/plans/{plan['id']}/decision", {'action': 'submit'})
                if offset < 0:
                    api.call('POST', f"/api/oee/plans/{plan['id']}/decision", {'action': 'approve', 'note': '[DEMO] Sample approval'})
                    counts['approved'] += 1
                else:
                    counts['pending'] += 1
    for machine in machines:
        parts = api.call('GET', f"/api/oee/machine-parts/{machine['id']}")
        if not any(part['name'] == '[DEMO] Bearing - Due Replacement' for part in parts):
            api.call('POST', f"/api/oee/machine-parts/{machine['id']}", {'name': '[DEMO] Bearing - Due Replacement', 'installedDate': str(today - dt.timedelta(days=90)), 'serviceLife': 30, 'lifeUnit': 'DAYS'})
    return counts


def main():
    parser = argparse.ArgumentParser(description='Seed labelled demo records through the OEE API.')
    parser.add_argument('--url', required=True, help='Application API base URL, e.g. https://gmk-oee.revtech-id.com')
    parser.add_argument('--origin', help='Frontend origin allowed by the API (defaults to --url origin)')
    args = parser.parse_args()
    parsed = urllib.parse.urlsplit(args.url)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc or parsed.path not in ('', '/') or parsed.query or parsed.fragment or parsed.username or (parsed.scheme == 'http' and parsed.hostname not in ('localhost', '127.0.0.1')):
        parser.error('Use an HTTPS origin or a loopback HTTP origin, without a path or credentials.')
    origin = args.origin or f'{parsed.scheme}://{parsed.netloc}'
    api = Api(args.url, origin)
    username = input('Administrator username: ').strip()
    password = getpass.getpass('Administrator password: ')
    api.call('POST', '/api/auth/login', {'username': username, 'password': password})
    today = dt.datetime.now(ZoneInfo('Asia/Jakarta')).date()
    counts = seed(api, today)
    print(f'Demo records created for {today - dt.timedelta(days=6)} through {today + dt.timedelta(days=7)}: {json.dumps(counts)}')
    print('All sample masters are prefixed [DEMO]. Existing records were not overwritten.')


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, urllib.error.URLError) as exc:
        print(f'Demo seed stopped: {exc}. Existing and previously created records were not removed.', file=sys.stderr)
        sys.exit(1)
