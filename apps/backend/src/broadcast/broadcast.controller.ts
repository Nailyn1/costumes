import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  BroadcastDateQuerySchema,
  BroadcastRequestSchema,
} from '@costumes/shared';
import type { RequestWithUser } from '../auth/active-user.interface';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { createZodDto } from '../common/zod-dto';
import { BroadcastService } from './broadcast.service';

class BroadcastRequest extends createZodDto(BroadcastRequestSchema) {}
class BroadcastDateQuery extends createZodDto(BroadcastDateQuerySchema) {}

@Controller('broadcasts')
@UseGuards(JwtAuthGuard)
export class BroadcastController {
  constructor(private readonly service: BroadcastService) {}
  @Get('early-pickup/candidates')
  async candidates(@Query() query: BroadcastDateQuery) {
    return {
      date: query.date,
      items: await this.service.candidates(query.date),
    };
  }
  @Post('early-pickup/preview')
  @HttpCode(200)
  preview(@Body() body: BroadcastRequest) {
    return this.service.preview(body, false);
  }
  @Post()
  create(@Body() body: BroadcastRequest, @Req() request: RequestWithUser) {
    return this.service.create(body, Number(request.user.id));
  }
  @Get('active')
  async active(@Query() query: BroadcastDateQuery, @Res() response: Response) {
    // Nest превращает возвращённый null в пустое тело, а контракт требует JSON null.
    response.json(await this.service.active(query.date));
  }
  @Get(':id')
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }
  @Post(':id/pause')
  @HttpCode(200)
  pause(@Param('id', ParseIntPipe) id: number) {
    return this.service.control(id, 'pause');
  }
  @Post(':id/resume')
  @HttpCode(200)
  resume(@Param('id', ParseIntPipe) id: number) {
    return this.service.control(id, 'resume');
  }
  @Post(':id/stop')
  @HttpCode(200)
  stop(@Param('id', ParseIntPipe) id: number) {
    return this.service.control(id, 'stop');
  }
}
