import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthenticatedUser } from '../../shared/auth/jwt-payload.interface';
import { CurrentUser } from '../../shared/decorators/current-user.decorator';
import { Public } from '../../shared/decorators/public.decorator';
import { TenantGuard } from '../../shared/guards/tenant.guard';
import {
  ConnectProductInstagramManualDto,
  ProductInstagramStatusResponseDto,
  SelectProductInstagramAccountDto,
  StartInstagramOAuthResponseDto,
  UpdateProductInstagramAppConfigDto,
} from './dto/product-instagram.dto';
import { ProductInstagramService } from './product-instagram.service';

@Controller('products/instagram/oauth')
export class ProductInstagramOAuthCallbackController {
  constructor(private readonly instagramService: ProductInstagramService) {}

  @Public()
  @Get('callback')
  async handleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Query('error_description') errorDescription: string | undefined,
    @Query('error_reason') errorReason: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    const redirectUrl = await this.instagramService.handleOAuthCallback({
      code,
      state,
      error,
      error_description: errorDescription,
      error_reason: errorReason,
    });
    res.redirect(302, redirectUrl);
  }
}

@Controller('products')
@UseGuards(TenantGuard)
export class ProductInstagramController {
  constructor(private readonly instagramService: ProductInstagramService) {}

  @Get(':id/instagram')
  getStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.getStatus(user.tenantId!, id);
  }

  @Patch(':id/instagram/app-config')
  updateAppConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateProductInstagramAppConfigDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.updateAppConfig(user.tenantId!, id, body);
  }

  @Post(':id/instagram/oauth/start')
  startOAuth(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StartInstagramOAuthResponseDto> {
    return this.instagramService.startOAuth(user.tenantId!, id);
  }

  @Post(':id/instagram/manual-connect')
  connectManual(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ConnectProductInstagramManualDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.connectManual(user.tenantId!, id, body);
  }

  @Post(':id/instagram/select-account')
  selectAccount(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SelectProductInstagramAccountDto,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.selectAccount(user.tenantId!, id, body.igUserId);
  }

  @Post(':id/instagram/refresh-token')
  refreshToken(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.refreshToken(user.tenantId!, id);
  }

  @Delete(':id/instagram')
  disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query('clearAppConfig') clearAppConfig?: string,
  ): Promise<ProductInstagramStatusResponseDto> {
    return this.instagramService.disconnect(
      user.tenantId!,
      id,
      clearAppConfig === 'true',
    );
  }
}
