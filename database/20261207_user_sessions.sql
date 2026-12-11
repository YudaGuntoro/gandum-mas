-- Jalankan pada database Gandum Mas OEE yang sudah ada. Tidak mengubah data lain.
USE db_gandum_mas_oee;
CREATE TABLE IF NOT EXISTS user_sessions (session_id VARCHAR(32) NOT NULL PRIMARY KEY, user_id INT NOT NULL, expires_at DATETIME NOT NULL, revoked_at DATETIME NULL, INDEX ix_sessions_user (user_id), INDEX ix_sessions_expiry (expires_at), FOREIGN KEY (user_id) REFERENCES users(id));
