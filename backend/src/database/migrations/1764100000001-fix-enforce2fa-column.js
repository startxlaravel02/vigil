// enforce2fa's column was created as enforce_2fa, but every camelCase->snake_case helper in this
// codebase turns the property "enforce2fa" into the column name "enforce2fa" (no underscore before
// the digit) since there's no letter-case transition for the regex to split on. That mismatch made
// every update to it fail with "column enforce2fa does not exist". Renaming the column to match.
class FixEnforce2faColumn1764100000001 {
  constructor() {
    this.name = 'FixEnforce2faColumn1764100000001';
  }

  async up(queryRunner) {
    await queryRunner.query('ALTER TABLE organizations RENAME COLUMN enforce_2fa TO enforce2fa');
  }

  async down(queryRunner) {
    await queryRunner.query('ALTER TABLE organizations RENAME COLUMN enforce2fa TO enforce_2fa');
  }
}

module.exports = { FixEnforce2faColumn1764100000001 };
