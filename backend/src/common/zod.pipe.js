const { Body, Query, Param } = require('@nestjs/common');
const { z } = require('zod');
const { AppError, validationFailed } = require('./errors');

class ZodPipe {
  constructor(schema, kind = 'body') {
    this.schema = schema;
    this.kind = kind;
  }

  transform(value) {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    if (this.kind === 'query') throw new AppError(400, 'INVALID_QUERY', 'Invalid query parameters', details);
    throw validationFailed(details);
  }
}

const ZBody = (schema) => Body(new ZodPipe(schema));
const ZQuery = (schema) => Query(new ZodPipe(schema, 'query'));
const uuidParam = (name) => Param(name, new ZodPipe(z.string().uuid(), 'query'));

const strict = (shape) => z.object(shape).strict();

const intParam = (name) => Param(name, new ZodPipe(z.coerce.number().int().positive(), 'query'));

module.exports = { ZodPipe, ZBody, ZQuery, uuidParam, intParam, strict };
