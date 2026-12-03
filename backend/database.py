import psycopg

def get_connection():
    return psycopg.connect(
        dbname="complaint_management",
        user="postgres",
        password="asmita@2007",
        host="localhost",
        port="5432"
    )