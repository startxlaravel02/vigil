const channels = [
  require('./email.channel'), require('./telegram.channel'), require('./slack.channel'),
  require('./discord.channel'), require('./teams.channel'), require('./webhook.channel'),
];

const registry = Object.fromEntries(channels.map((c) => [c.type, c]));
const CHANNEL_TYPES = [...Object.keys(registry), 'in_app'];

module.exports = { registry, CHANNEL_TYPES };
