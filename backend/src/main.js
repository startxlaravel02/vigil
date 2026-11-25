require('./register');
require('./bootstrap').start().catch((err) => {
  console.error(err);
  process.exit(1);
});
