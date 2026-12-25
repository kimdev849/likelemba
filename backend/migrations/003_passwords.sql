-- LIKELEMBA+ — password login
-- Signup stays phone + OTP (simulated while no SMS gateway is configured).
-- Login uses phone + password. The hash is produced with scrypt by the backend.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
