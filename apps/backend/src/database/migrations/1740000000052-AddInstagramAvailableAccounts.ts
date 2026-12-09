import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInstagramAvailableAccounts1740000000052 implements MigrationInterface {
  name = 'AddInstagramAvailableAccounts1740000000052';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE product_instagram_accounts
      ADD COLUMN IF NOT EXISTS available_accounts JSONB
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE product_instagram_accounts
      DROP COLUMN IF EXISTS available_accounts
    `);
  }
}
