// Se ejecuta antes de importar AppModule, que lee estas variables al cargarse.
// Son valores fijos para que las pruebas nunca usen la base de datos de .env.
process.env.TASKS_DB_HOST = 'localhost';
process.env.TASKS_DB_USER = 'tasklane';
process.env.TASKS_DB_PASSWORD = 'tasklane';
process.env.TASKS_DB_NAME = 'tasklane_test';
process.env.JWT_SECRET = 'test-secret';
