import { Controller, Get, Patch, Param, Body, UseGuards, Request } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@ApiTags('Admin')
@Controller('admin')
export class AdminController {
  constructor(private adminService: AdminService) {}

  @Get('pending-registrations')
  @ApiOperation({ summary: 'Get all donor and customer registrations awaiting admin verification' })
  getPendingRegistrations() {
    return this.adminService.getPendingRegistrations();
  }

  @Patch('approve-registration/:userId')
  @ApiOperation({ summary: 'Approve customer registration and dispatch AWS SES confirmation email' })
  approveRegistration(
    @Param('userId') userId: string,
    @Body('approvedBy') approvedBy?: string,
  ) {
    return this.adminService.approveRegistration(userId, approvedBy || 'Administrator');
  }

  @Patch('reject-registration/:userId')
  @ApiOperation({ summary: 'Reject customer registration' })
  rejectRegistration(
    @Param('userId') userId: string,
    @Body('reason') reason?: string,
  ) {
    return this.adminService.rejectRegistration(userId, reason);
  }
}
