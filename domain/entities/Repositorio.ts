export interface CarpetaRepositorio {
  id: string;
  parentId: string | null;
  nombre: string;
  createdAt: string;
}

export interface VersionRepositorio {
  id: string;
  numero: number;
  subidoPor: string;
  fechaSubida: string;
  tamanoBytes: number;
  mimeType: string;
}

export interface ArchivoRepositorio {
  id: string;
  carpetaId: string;
  nombre: string;
  creadoPor: string;
  fechaSubida: string;
  puedeAdministrar: boolean;
  versiones: VersionRepositorio[];
}

export interface ContenidoRepositorio {
  carpetas: CarpetaRepositorio[];
  archivos: ArchivoRepositorio[];
}
