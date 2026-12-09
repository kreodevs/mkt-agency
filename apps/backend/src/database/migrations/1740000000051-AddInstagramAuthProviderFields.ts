import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddInstagramAuthProviderFields1740000000051 implements MigrationInterface {
  name = 'AddInstagramAuthProviderFields1740000000051';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE product_instagram_accounts
      ADD COLUMN IF NOT EXISTS auth_provider VARCHAR(32) NOT NULL DEFAULT 'facebook_login',
      ADD COLUMN IF NOT EXISTS login_config_id VARCHAR(128),
      ADD COLUMN IF NOT EXISTS facebook_page_id VARCHAR(128),
      ADD COLUMN IF NOT EXISTS facebook_page_name VARCHAR(255)
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE product_instagram_accounts
      DROP COLUMN IF EXISTS facebook_page_name,
      DROP COLUMN IF EXISTS facebook_page_id,
      DROP COLUMN IF EXISTS login_config_id,
      DROP COLUMN IF EXISTS auth_provider
    `);
  }
}
