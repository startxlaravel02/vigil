const { z } = require('zod');
const { strict } = require('../common/zod.pipe');
const { passwordSchema } = require('./password');

const email = z.string().trim().email().max(200);

module.exports = {
  register: strict({
    email, password: passwordSchema, name: z.string().trim().min(1).max(80),
    orgName: z.string().trim().min(2).max(80).optional(), timezone: z.string().max(60).optional(),
  }),
  login: strict({ email, password: z.string().min(1).max(128), totpCode: z.string().max(20).optional() }),
  forgot: strict({ email }),
  reset: strict({ token: z.string().min(10).max(200), password: passwordSchema }),
  token: strict({ token: z.string().min(10).max(200) }),
  resend: strict({ email }),
  google: strict({ idToken: z.string().min(10) }),
  accept: strict({ token: z.string().min(10).max(200), name: z.string().trim().min(1).max(80).optional(), password: passwordSchema.optional() }),
  code: strict({ code: z.string().min(6).max(20) }),
  disable2fa: strict({ password: z.string().max(128).default(''), code: z.string().min(6).max(20) }),
};
