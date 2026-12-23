import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Register and log in (e2e)', () => {
  let app: INestApplication<App>;
  // Correo nuevo en cada ejecución: las pruebas se pueden repetir sin limpiar la base
  const ana = {
    email: `ana-${randomUUID()}@example.com`,
    name: 'Ana',
    password: 'secret123',
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();

    await request(app.getHttpServer())
      .post('/auth/register')
      .send(ana)
      .expect(201)
      .expect(({ body }) => {
        // La respuesta no incluye la contraseña ni su hash
        expect(Object.keys(body).sort()).toEqual(['email', 'id', 'name']);
      });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('returns a token that identifies the user', async () => {
    const login = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: ana.email, password: ana.password })
      .expect(200);

    await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({ email: ana.email, name: ana.name });
      });
  });

  it('rejects an email that is already registered', () => {
    return request(app.getHttpServer())
      .post('/auth/register')
      .send(ana)
      .expect(409);
  });

  it('answers the same to a wrong password and to an unknown email', async () => {
    const wrongPassword = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: ana.email, password: 'wrong-password' })
      .expect(401);
    const unknownEmail = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: `nobody-${randomUUID()}@example.com`, password: 'x' })
      .expect(401);

    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });
});
