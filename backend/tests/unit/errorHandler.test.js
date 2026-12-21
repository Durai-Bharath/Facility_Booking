import { describe, it, expect, vi, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import request from 'supertest';

const require = createRequire(import.meta.url);
const express = require('express');
const mongoose = require('mongoose');
const AppError = require('../../src/lib/AppError');
const logger = require('../../src/lib/logger');
const { errorHandler, notFound } = require('../../src/middleware/errorHandler');

function appThatThrows(error) {
  const app = express();
  app.use(express.json());
  app.post('/json', (req, res) => res.json(req.body));
  app.get('/boom', async () => {
    throw error;
  });
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

afterEach(() => vi.restoreAllMocks());

describe('errorHandler', () => {
  it('returns AppError status, message and code', async () => {
    const res = await request(appThatThrows(AppError.conflict('Already booked'))).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'Already booked', code: 'CONFLICT' });
  });

  it('hides unexpected error details and logs them server-side', async () => {
    const logSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const res = await request(appThatThrows(new Error('secret internal detail at /srv/app.js:12'))).get('/boom');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error', code: 'INTERNAL_ERROR' });
    expect(JSON.stringify(res.body)).not.toMatch(/secret|\/srv/);
    expect(res.headers['content-type']).toMatch(/json/);
    expect(logSpy).toHaveBeenCalledOnce();
  });

  it('maps a Mongoose CastError to 400 without leaking the model name', async () => {
    const castError = new mongoose.Error.CastError('ObjectId', 'not-an-id', '_id');
    const res = await request(appThatThrows(castError)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid value for _id');
  });

  it('maps a duplicate key error to 409', async () => {
    const dup = Object.assign(new Error('E11000 duplicate key error collection: x.facilities'), {
      code: 11000,
      keyValue: { name: 'R101' },
    });
    const res = await request(appThatThrows(dup)).get('/boom');
    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: 'A record with this name already exists', code: 'DUPLICATE' });
  });

  it('maps a Mongoose ValidationError to 400 with field details', async () => {
    const err = new mongoose.Error.ValidationError();
    err.addError('type', new mongoose.Error.ValidatorError({ path: 'type', message: 'Invalid type' }));
    const res = await request(appThatThrows(err)).get('/boom');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details).toEqual([{ field: 'type', message: 'Invalid type' }]);
  });

  it('returns 400 JSON for malformed JSON bodies', async () => {
    const res = await request(appThatThrows(null))
      .post('/json')
      .set('Content-Type', 'application/json')
      .send('{"bad json');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Request body is not valid JSON');
  });

  it('returns JSON 404 for unknown routes', async () => {
    const res = await request(appThatThrows(null)).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Route not found: GET /nope', code: 'NOT_FOUND' });
  });
});
