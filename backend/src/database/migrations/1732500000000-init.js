const fs = require('fs');
const path = require('path');

const sql = () => fs.readFileSync(path.join(__dirname, 'sql', '001-init.sql'), 'utf8');

class Init1732500000000 {
  constructor() {
    this.name = 'Init1732500000000';
  }

  async up(queryRunner) {
    await queryRunner.query(sql());
  }

  async down(queryRunner) {
    await queryRunner.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  }
}

module.exports = { Init1732500000000 };
