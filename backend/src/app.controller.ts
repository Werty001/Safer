import { Controller, Get } from '@nestjs/common';
import { Public } from './auth/auth.guard';
import { DbService } from './db.service';
import { NoThrottle } from './throttle';

@NoThrottle()
@Controller()
export class AppController {
  constructor(private db: DbService) {}

  @Public()
  @Get('health')
  async health() {
    await this.db.query('SELECT 1');
    return { status: 'ok' };
  }
}
