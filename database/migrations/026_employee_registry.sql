CREATE TABLE IF NOT EXISTS investigator_registry (
  employee_id varchar(40) PRIMARY KEY CHECK (employee_id ~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$'),
  official_email varchar(150) UNIQUE NOT NULL CHECK (official_email = lower(trim(official_email))),
  full_name varchar(150) NOT NULL,
  department varchar(100) NOT NULL,
  designation varchar(100) NOT NULL,
  created_by integer NOT NULL REFERENCES users(user_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  requested_at timestamptz,
  retired_at timestamptz,
  retired_by integer REFERENCES users(user_id),
  CHECK ((retired_at IS NULL) = (retired_by IS NULL))
);
