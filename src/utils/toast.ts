import { toast } from "sonner";

export const showError = (error: string | Error | unknown) => {
  let message: string;
  if (typeof error === 'string') {
    message = error;
  } else if (error instanceof Error) {
    message = error.message;
  } else if (typeof error === 'object' && error !== null) {
    // Bandome gauti pranešimą iš dažnų klaidų objektų struktūrų (pvz., Supabase klaidų)
    if ('message' in error && typeof (error as { message: string }).message === 'string') {
      message = (error as { message: string }).message;
    } else if ('description' in error && typeof (error as { description: string }).description === 'string') {
      // Kartais Supabase klaidos gali turėti 'description'
      message = (error as { description: string }).description;
    } else if ('error_description' in error && typeof (error as { error_description: string }).error_description === 'string') {
      // Autentifikacijos klaidoms
      message = (error as { error_description: string }).error_description;
    } else if ('name' in error && typeof (error as { name: string }).name === 'string' && 'status' in error && typeof (error as { status: number }).status === 'number') {
      // Tvarkome bendras Supabase API klaidas, kurios gali neturėti 'message', bet turi 'name' ir 'status'
      message = `Klaida: ${(error as { name: string }).name} (Statusas: ${(error as { status: number }).status})`;
    }
    else {
      // Atsarginis variantas bendriems objektams, bandome paversti į JSON, kad gautume daugiau informacijos
      try {
        message = JSON.stringify(error);
      } catch (e) {
        // Jei stringify nepavyksta, tai greičiausiai yra ciklinė struktūra ar sudėtingas objektas
        message = 'Įvyko nežinoma klaida. Nepavyko apdoroti klaidos objekto.';
      }
    }
  } else {
    message = 'Įvyko nežinoma klaida.';
  }
  toast.error(message);
};

export const showSuccess = (message: string) => {
  toast.success(message);
};