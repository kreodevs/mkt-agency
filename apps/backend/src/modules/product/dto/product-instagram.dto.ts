import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type {
  InstagramAccountCandidate,
  InstagramAccountStatus,
  InstagramAuthProvider,
  InstagramConnectionMode,
} from '../infrastructure/typeorm/product-instagram-account.entity';

export class UpdateProductInstagramAppConfigDto {
  @IsString()
  @MinLength(4)
  @MaxLength(128)
  appId!: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(256)
  appSecret?: string;

  @IsOptional()
  @IsIn(['facebook_login', 'unified_login', 'instagram_login'])
  authProvider?: InstagramAuthProvider;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  loginConfigId?: string;
}

export class ConnectProductInstagramManualDto {
  @IsString()
  @MinLength(10)
  @MaxLength(1024)
  accessToken!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  igUserId?: string;
}

export class SelectProductInstagramAccountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  igUserId!: string;
}

export class ProductInstagramStatusResponseDto {
  productId!: string;
  connected!: boolean;
  status!: InstagramAccountStatus;
  connectionMode!: InstagramConnectionMode;
  authProvider!: InstagramAuthProvider;
  loginConfigId!: string | null;
  facebookPageId!: string | null;
  facebookPageName!: string | null;
  availableAccounts!: InstagramAccountCandidate[];
  appId!: string | null;
  hasAppSecret!: boolean;
  appConfigured!: boolean;
  redirectUri!: string;
  igUserId!: string | null;
  username!: string | null;
  name!: string | null;
  accountType!: string | null;
  profilePictureUrl!: string | null;
  scopes!: string[];
  tokenExpiresAt!: string | null;
  connectedAt!: string | null;
  lastPublishedAt!: string | null;
  lastError!: string | null;
}

export class StartInstagramOAuthResponseDto {
  authorizeUrl!: string;
  redirectUri!: string;
}

export class PublishInstagramContentResponseDto {
  contentId!: string;
  externalPostId!: string;
  permalink!: string | null;
  publishedAt!: string;
  username!: string | null;
  mediaFormat!: 'feed_image' | 'carousel' | 'story' | 'reel';
}
