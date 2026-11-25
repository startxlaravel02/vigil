module.exports = {
  presets: [['@babel/preset-env', { targets: { node: '20' } }]],
  plugins: [
    ['@babel/plugin-proposal-decorators', { legacy: true }],
    ['@babel/plugin-transform-class-properties', { loose: true }],
  ],
};
