import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

export type InstagramConnectionMode = 'oauth' | 'manual';
export type InstagramAccountStatus =
  | 'disconnected'
  | 'pending_selection'
  | 'connected'
  | 'token_expired'
  | 'error';
export type InstagramAuthProvider = 'facebook_login' | 'unified_login' | 'instagram_login';

export interface InstagramAccountCandidate {
  igUserId: string;
  username: string | null;
  name: string | null;
  profilePictureUrl: string | null;
  pageId: string | null;
  pageName: string | null;
}

@Entity({ name: 'product_instagram_accounts' })
@Index(['tenantId', 'productId'], { unique: true })
export class ProductInstagramAccountEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @Column({ name: 'app_id', type: 'varchar', length: 128, nullable: true })
  appId!: string | null;

  @Column({ name: 'app_secret_enc', type: 'text', nullable: true })
  appSecretEnc!: string | null;

  @Column({ name: 'auth_provider', type: 'varchar', length: 32, default: 'facebook_login' })
  authProvider!: InstagramAuthProvider;

  @Column({ name: 'login_config_id', type: 'varchar', length: 128, nullable: true })
  loginConfigId!: string | null;

  @Column({ name: 'facebook_page_id', type: 'varchar', length: 128, nullable: true })
  facebookPageId!: string | null;

  @Column({ name: 'facebook_page_name', type: 'varchar', length: 255, nullable: true })
  facebookPageName!: string | null;

  @Column({ name: 'available_accounts', type: 'jsonb', nullable: true })
  availableAccounts!: InstagramAccountCandidate[] | null;

  @Column({ name: 'ig_user_id', type: 'varchar', length: 128, nullable: true })
  igUserId!: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  username!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  name!: string | null;

  @Column({ name: 'account_type', type: 'varchar', length: 64, nullable: true })
  accountType!: string | null;

  @Column({ name: 'profile_picture_url', type: 'text', nullable: true })
  profilePictureUrl!: string | null;

  @Column({ name: 'access_token_enc', type: 'text', nullable: true })
  accessTokenEnc!: string | null;

  @Column({ name: 'token_expires_at', type: 'timestamptz', nullable: true })
  tokenExpiresAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  scopes!: string | null;

  @Column({ name: 'connection_mode', type: 'varchar', length: 32, default: 'oauth' })
  connectionMode!: InstagramConnectionMode;

  @Column({ type: 'varchar', length: 32, default: 'disconnected' })
  status!: InstagramAccountStatus;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError!: string | null;

  @Column({ name: 'connected_at', type: 'timestamptz', nullable: true })
  connectedAt!: Date | null;

  @Column({ name: 'last_published_at', type: 'timestamptz', nullable: true })
  lastPublishedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
