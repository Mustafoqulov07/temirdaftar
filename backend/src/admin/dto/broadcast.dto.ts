import { IsNotEmpty, IsString, Length } from 'class-validator';

export class BroadcastDto {
  @IsNotEmpty()
  @IsString()
  @Length(1, 4000, { message: 'Xabar matni 1 dan 4000 belgigacha boʻlishi kerak' })
  message: string;
}
