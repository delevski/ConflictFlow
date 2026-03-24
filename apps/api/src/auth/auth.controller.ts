import { Body, Controller, Post } from '@nestjs/common';
import { IsString, MinLength } from 'class-validator';
import { AuthService } from './auth.service';

class LoginDto {
  @IsString()
  @MinLength(8)
  adminSecret!: string;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('token')
  login(@Body() body: LoginDto) {
    return this.auth.issueTokenFromAdminSecret(body.adminSecret);
  }
}
