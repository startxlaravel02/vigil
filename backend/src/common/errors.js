const { Catch, HttpException } = require('@nestjs/common');
const { logger } = require('./logger');

class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
const unauthorized = (message = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', message);
const forbidden = (message = 'You do not have permission to do this') => new AppError(403, 'FORBIDDEN', message);
const notFound = (what = 'Resource') => new AppError(404, 'NOT_FOUND', `${what} not found`);
const conflict = (message, code = 'CONFLICT') => new AppError(409, code, message);
const validationFailed = (details, message = 'Validation failed') => new AppError(422, 'VALIDATION_FAILED', message, details);
const limitExceeded = (message) => new AppError(402, 'PLAN_LIMIT_EXCEEDED', message);
const tooMany = (message = 'Too many requests') => new AppError(429, 'RATE_LIMITED', message);

@Catch()
class ErrorFilter {
  catch(exception, host) {
    const res = host.switchToHttp().getResponse();
    const req = host.switchToHttp().getRequest();
    let body;
    if (exception instanceof AppError) {
      body = { statusCode: exception.statusCode, code: exception.code, message: exception.message };
      if (exception.details) body.details = exception.details;
    } else if (exception instanceof HttpException) {
      const status = exception.getStatus();
      body = { statusCode: status, code: status === 404 ? 'NOT_FOUND' : 'HTTP_ERROR', message: exception.message };
    } else if (exception && exception.type === 'entity.too.large') {
      body = { statusCode: 413, code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' };
    } else {
      logger.error({ err: exception, reqId: req.id, path: req.url }, 'unhandled error');
      body = { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong' };
    }
    if (res.headersSent) return;
    res.status(body.statusCode).json(body);
  }
}
module.exports = {
  AppError, ErrorFilter,
  badRequest, unauthorized, forbidden, notFound, conflict, validationFailed, limitExceeded, tooMany,
};
