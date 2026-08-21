import os

import psycopg2
from dotenv import dotenv_values


# Load the existing backend .env file.
ENV_PATH = os.path.join(
    os.path.dirname(__file__),
    "..",
    "backend",
    ".env"
)

env = dotenv_values(ENV_PATH)


def get_connection():
    return psycopg2.connect(
        host=env.get("DB_HOST"),
        port=env.get("DB_PORT", "5432"),
        dbname=env.get("DB_NAME"),
        user=env.get("DB_USER"),
        password=env.get("DB_PASSWORD"),
    )


def test_connection():
    connection = None

    try:
        connection = get_connection()

        with connection.cursor() as cursor:
            cursor.execute("SELECT NOW()")
            result = cursor.fetchone()

        print("PostgreSQL connection: READY")
        print("Database time:", result[0])

    finally:
        if connection:
            connection.close()


if __name__ == "__main__":
    test_connection()
