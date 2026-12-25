import { IsNotEmpty, IsString, Length } from 'class-validator';

export class ResetStorePasswordDto {
  @IsNotEmpty()
  @IsString()
  @Length(6, 20, { message: 'Parol uzunligi 6 dan 20 gacha boʻlishi kerak' })
  newPassword: string;
}
