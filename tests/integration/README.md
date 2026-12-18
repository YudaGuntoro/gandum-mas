# Isolated MySQL smoke test

Build with `dotnet test tests/GandumMasOee.Tests/GandumMasOee.Tests.csproj -c Release`, then run `python tests/integration/mysql_smoke.py` from any directory. Requires Windows, Python with PyMySQL, and MySQL 8 server/client binaries. Set `MYSQL_BIN_DIRECTORY` if binaries are outside `C:/Program Files/MySQL/MySQL Server 8.0/bin`.

The runner checks that loopback ports 33318 and 5242 are free, creates a fresh `.verify-mysql-*` workspace, initializes an isolated MySQL server, applies the bootstrap schema, seeds random synthetic credentials, and launches the API. It exercises planning, machine events, maintenance, quality, approval, reports, seven XLSX downloads, forbidden actions, revoked sessions and concurrent duplicate plans. It then shuts down its disposable database and verifies liveness 200, readiness 503 and safe login failure 503. Its child process trees are stopped on exit. It never connects to an existing application database. Test data and logs remain under the ignored workspace for diagnosis; remove them only after checking their resolved paths.

This complements the in-memory HTTP pipeline tests. It does not certify production backups, infrastructure, sustained load or all concurrency scenarios.
