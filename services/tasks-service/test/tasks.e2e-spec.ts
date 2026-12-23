import { randomUUID } from 'node:crypto';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';

describe('Tasks (e2e)', () => {
  let app: INestApplication<App>;
  let authService: Server; // auth-service simulado: solo responde quién es Ben
  let authResponds = true;

  const ben = { id: randomUUID(), email: 'ben@example.com', name: 'Ben' };
  let ownerToken: string;
  let assigneeToken: string;
  let strangerToken: string;

  const api = () => request(app.getHttpServer());
  const bearer = (token: string) => `Bearer ${token}`;

  async function createTask(): Promise<string> {
    const { body } = await api()
      .post('/tasks')
      .set('Authorization', bearer(ownerToken))
      .send({ title: 'Write the tests' })
      .expect(201);
    return body.id;
  }

  const assignToBen = (id: string) =>
    api()
      .post(`/tasks/${id}/assign`)
      .set('Authorization', bearer(ownerToken))
      .send({ email: ben.email });

  beforeAll(async () => {
    authService = createServer((_req, res) => {
      if (!authResponds) return; // acepta la conexión, pero nunca contesta
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(ben));
    });
    await new Promise<void>((done) => authService.listen(0, '127.0.0.1', done));
    const { port } = authService.address() as AddressInfo;
    process.env.AUTH_SERVICE_URL = `http://127.0.0.1:${port}`; // UsersClient la lee al crearse

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    await app.init();

    // Tokens firmados con el mismo JWT_SECRET, como los que emite auth-service
    const jwt = app.get(JwtService, { strict: false });
    ownerToken = jwt.sign({ sub: randomUUID(), email: 'ana@example.com' });
    assigneeToken = jwt.sign({ sub: ben.id, email: ben.email });
    strangerToken = jwt.sign({ sub: randomUUID(), email: 'cam@example.com' });
  });

  afterAll(async () => {
    await app?.close();
    authService.closeAllConnections();
    await new Promise((done) => authService.close(done));
  });

  it('asks for a token', () => {
    return api().get('/tasks').expect(401);
  });

  it('lets the owner edit and delete the task', async () => {
    const id = await createTask();
    const token = bearer(ownerToken);

    const { body } = await api()
      .patch(`/tasks/${id}`)
      .set('Authorization', token)
      .send({ title: 'New title' })
      .expect(200);
    expect(body.title).toBe('New title');

    await api().delete(`/tasks/${id}`).set('Authorization', token).expect(204);
    await api().get(`/tasks/${id}`).set('Authorization', token).expect(404);
  });

  it('lets the assignee see and complete the task, but nothing else', async () => {
    const id = await createTask();
    const token = bearer(assigneeToken);
    await api().get(`/tasks/${id}`).set('Authorization', token).expect(403);

    const { body: assigned } = await assignToBen(id).expect(200);
    expect(assigned.assigneeId).toBe(ben.id);

    await api().get(`/tasks/${id}`).set('Authorization', token).expect(200);
    const { body: completed } = await api()
      .patch(`/tasks/${id}/complete`)
      .set('Authorization', token)
      .expect(200);
    expect(completed.completed).toBe(true);

    await api()
      .patch(`/tasks/${id}`)
      .set('Authorization', token)
      .send({ title: 'Not mine' })
      .expect(403);
    await api()
      .post(`/tasks/${id}/assign`)
      .set('Authorization', token)
      .send({ email: ben.email })
      .expect(403);
    await api().delete(`/tasks/${id}`).set('Authorization', token).expect(403);
  });

  it('hides the task from everyone else', async () => {
    const id = await createTask();
    const token = bearer(strangerToken);

    await api().get(`/tasks/${id}`).set('Authorization', token).expect(403);
    await api().get('/tasks').set('Authorization', token).expect(200, []);
  });

  it('returns 503 when auth-service does not respond, and keeps working', async () => {
    const id = await createTask();

    authResponds = false;
    await assignToBen(id).expect(503); // UsersClient espera 3 segundos
    const { body } = await api()
      .get(`/tasks/${id}`)
      .set('Authorization', bearer(ownerToken))
      .expect(200);
    expect(body.assigneeId).toBeNull();
    authResponds = true;
  });
});
