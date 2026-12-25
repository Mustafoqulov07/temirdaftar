import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class ResetPasswordDto {
  @IsNotEmpty()
  @IsString()
  @Matches(/^\+998\d{9}$/, {
    message: 'Telefon raqam +998XXXXXXXXX formatida boʻlishi kerak',
  })
  phoneNumber: string;

  @IsNotEmpty()
  @IsString()
  @Length(4, 128, { message: 'Tasdiqlash kodi notoʻgʻri' })
  code: string;

  @IsNotEmpty()
  @IsString()
  @Length(6, 20, { message: 'Parol uzunligi 6 dan 20 gacha boʻlishi kerak' })
  newPassword: string;
}
