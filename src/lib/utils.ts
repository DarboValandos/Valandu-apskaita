import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { isSameDay, getYear, getMonth, getDate } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function getRoleDisplayName(role: string | null | undefined): string {
  if (!role) {
    return 'Nenurodyta';
  }
  switch (role.toLowerCase()) {
    case 'admin':
      return 'Kūrėjas';
    case 'manager':
      return 'Vadovas';
    case 'employee':
      return 'Darbuotojas';
    default:
      return role.charAt(0).toUpperCase() + role.slice(1); // Grąžina originalų, bet kapitalizuotą, jei neranda atitikmens
  }
}

// Funkcija Velykų sekmadieniui apskaičiuoti (Grigaliaus kalendorius)
// Supaprastinta versija, skirta tik nedarbo dienų žymėjimui.
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day); // month - 1, nes Date konstruktorius naudoja 0-indeksuotus mėnesius
}

export function isPublicHoliday(date: Date): boolean {
  const year = getYear(date);
  const month = getMonth(date); // 0-indexed (0 = sausis, 11 = gruodis)
  const day = getDate(date);

  // Fiksuotos datos šventės
  const fixedHolidays = [
    { month: 0, day: 1 },   // Sausio 1 d. – Naujųjų metų diena
    { month: 1, day: 16 },  // Vasario 16 d. – Lietuvos valstybės atkūrimo diena
    { month: 2, day: 11 },  // Kovo 11 d. – Lietuvos nepriklausomybės atkūrimo diena
    { month: 4, day: 1 },   // Gegužės 1 d. – Tarptautinė darbo diena
    { month: 5, day: 24 },  // Birželio 24 d. – Joninės (Rasos šventė)
    { month: 6, day: 6 },   // Liepos 6 d. – Valstybės (Lietuvos karaliaus Mindaugo karūnavimo) diena
    { month: 7, day: 15 },  // Rugpjūčio 15 d. – Žolinė (Švč. Mergelės Marijos ėmimo į dangų diena)
    { month: 10, day: 1 },  // Lapkričio 1 d. – Visų Šventųjų diena
    { month: 10, day: 2 },  // Lapkričio 2 d. – Mirusiųjų atminimo (Vėlinių) diena
    { month: 11, day: 24 }, // Gruodžio 24 d. – Kūčios
    { month: 11, day: 25 }, // Gruodžio 25 d. – Kalėdos
    { month: 11, day: 26 }, // Gruodžio 26 d. – antroji Kalėdų diena
  ];

  for (const holiday of fixedHolidays) {
    if (month === holiday.month && day === holiday.day) {
      return true;
    }
  }

  // Kilnojamos šventės: Velykos (pirmoji ir antroji dienos)
  const easterSunday = getEasterSunday(year);
  const easterMonday = new Date(easterSunday);
  easterMonday.setDate(easterSunday.getDate() + 1);

  if (isSameDay(date, easterSunday) || isSameDay(date, easterMonday)) {
    return true;
  }

  // Tėvo diena (pirmasis birželio sekmadienis) visada yra sekmadienis, todėl ją jau apima isWeekend patikrinimas.
  // Konstitucijos diena (spalio 25 d.) yra valstybinė šventė, bet nėra nedarbo diena, todėl neįtraukiama.

  return false;
}