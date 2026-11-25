const { SetMetadata, createParamDecorator } = require('@nestjs/common');

const Public = () => SetMetadata('public', true);
const NoOrg = () => SetMetadata('noOrg', true);
const StaffOnly = () => SetMetadata('staff', true);
const Perm = (name) => SetMetadata('perm', name);
const RateLimit = (name, max, windowSec) => SetMetadata('rateLimit', { name, max, windowSec });
const Auth = createParamDecorator((_, ctx) => ctx.switchToHttp().getRequest().auth);
const Req = createParamDecorator((_, ctx) => ctx.switchToHttp().getRequest());

const ROLE_RANK = { viewer: 1, member: 2, admin: 3, owner: 4 };
const PERMISSIONS = {
  view: 'viewer',
  'monitor.write': 'member',
  'incident.ack': 'member',
  'status.manage': 'member',
  'mail.use': 'member',
  'alert.manage': 'admin',
  'org.admin': 'admin',
  'org.owner': 'owner',
};

const can = (role, perm) => (ROLE_RANK[role] || 0) >= ROLE_RANK[PERMISSIONS[perm] || 'owner'];
const isRead = (perm) => perm === 'view';

module.exports = { Public, NoOrg, StaffOnly, Perm, RateLimit, Auth, Req, can, isRead, ROLE_RANK, PERMISSIONS };
