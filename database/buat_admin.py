import base64
import getpass
import hashlib
import re
import secrets

print('Membuat SQL untuk akun administrator awal. Tidak ada password yang disimpan dalam file.')
username = input('Username administrator (huruf, angka, titik, garis bawah, atau strip): ').strip()
if not re.fullmatch(r'[A-Za-z0-9_.-]{3,80}', username):
    raise SystemExit('Username tidak valid.')
password = getpass.getpass('Password baru (minimal 12 karakter): ')
if len(password) < 12 or password != getpass.getpass('Ulangi password: '):
    raise SystemExit('Password terlalu pendek atau tidak cocok.')
salt = secrets.token_bytes(16)
hash_value = hashlib.pbkdf2_hmac('sha256', password.encode(), salt, 600000, 32)
print('\nJalankan SQL berikut pada database db_gandum_mas_oee:')
print("INSERT INTO users (username, full_name, role, status, password_hash, password_salt) VALUES "
      f"('{username}', 'Administrator Gandum Mas', 'ADMIN', 'ACTIVE', "
      f"'pbkdf2-sha256$600000${base64.b64encode(hash_value).decode()}', '{base64.b64encode(salt).decode()}');")
