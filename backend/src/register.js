require('reflect-metadata');
const path = require('path');
require('@babel/register')({
  only: [path.join(__dirname), path.join(__dirname, '..', 'probe')],
  extensions: ['.js'],
  cache: true,
});
