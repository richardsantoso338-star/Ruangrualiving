import { ThemeTokens } from '../types/crm';

export const LIGHT_THEME: ThemeTokens = {
  bg: 'bg-[#F6F3EC]',
  surface: 'bg-[#FAF8F4]',
  surfaceVar: 'bg-[#EFEAE0]',
  border: 'border-[#DDD4C4]',
  text: 'text-[#24211D]',
  textSec: 'text-[#6E685F]',
  primary: 'text-[#9A6B3F]',
  primaryBg: 'bg-[#9A6B3F]',
  primaryContainer: 'bg-[#E8DACA]',
  onPrimaryContainer: 'text-[#5C3D1E]',
  inputBg: 'bg-[#FFFFFF]',
};

export const DARK_THEME: ThemeTokens = {
  bg: 'bg-[#1D1A16]',
  surface: 'bg-[#26221C]',
  surfaceVar: 'bg-[#2E2922]',
  border: 'border-[#3E372E]',
  text: 'text-[#F5F1E8]',
  textSec: 'text-[#B8AFA2]',
  primary: 'text-[#D6AE80]',
  primaryBg: 'bg-[#C59B6D]',
  primaryContainer: 'bg-[#3D2E1E]',
  onPrimaryContainer: 'text-[#EED8BD]',
  inputBg: 'bg-[#191612]',
};

export function getThemeTokens(darkTheme: boolean): ThemeTokens {
  return darkTheme ? DARK_THEME : LIGHT_THEME;
}
