import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { UserRole, createUserSchema, updateProfileSchema, updateRoleSchema } from '@gsk/shared';
import type { CreateUserDto, UpdateProfileDto, UpdateRoleDto } from '@gsk/shared';
import { Roles } from '../common/roles.decorator';
import { ZodPipe } from '../common/zod.pipe';
import { CurrentUser, RequestUser } from '../common/current-user.decorator';
import { ConsentExempt } from '../common/public.decorator';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Создание пользователя, в том числе стороннего председателя. */
  @Post()
  @Roles(UserRole.ADMIN)
  create(@Body(new ZodPipe(createUserSchema)) dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Get('me')
  @ConsentExempt()
  me(@CurrentUser() user: RequestUser) {
    return this.users.findById(user.sub);
  }

  @Patch('me')
  updateMe(@CurrentUser() user: RequestUser, @Body(new ZodPipe(updateProfileSchema)) dto: UpdateProfileDto) {
    return this.users.updateProfile(user.sub, dto);
  }

  /** Правление видит реестр пайщиков, но не может менять роли. */
  @Get()
  @Roles(UserRole.ADMIN, UserRole.CHAIRMAN, UserRole.BOARD_MEMBER)
  list() {
    return this.users.list();
  }

  @Patch(':id/role')
  @Roles(UserRole.ADMIN)
  updateRole(
    @CurrentUser() admin: RequestUser,
    @Param('id') id: string,
    @Body(new ZodPipe(updateRoleSchema)) dto: UpdateRoleDto,
  ) {
    return this.users.updateRole(admin.sub, id, dto);
  }
}
