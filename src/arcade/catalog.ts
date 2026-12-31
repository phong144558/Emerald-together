export interface ArcadeGame {
  id: string;
  name: string;
  system: "Neo Geo" | "CPS-1" | "CPS-2";
  bios: boolean;
}

export const ARCADE_GAMES: ArcadeGame[] = [
  { id: "kof94", name: "The King of Fighters '94", system: "Neo Geo", bios: true },
  { id: "kof95", name: "The King of Fighters '95", system: "Neo Geo", bios: true },
  { id: "kof96", name: "The King of Fighters '96", system: "Neo Geo", bios: true },
  { id: "kof97", name: "The King of Fighters '97", system: "Neo Geo", bios: true },
  { id: "kof98", name: "The King of Fighters '98", system: "Neo Geo", bios: true },
  { id: "kof99", name: "The King of Fighters '99", system: "Neo Geo", bios: true },
  { id: "kof2000", name: "The King of Fighters 2000", system: "Neo Geo", bios: true },
  { id: "kof2001", name: "The King of Fighters 2001", system: "Neo Geo", bios: true },
  { id: "kof2002", name: "The King of Fighters 2002", system: "Neo Geo", bios: true },
  { id: "kof2003", name: "The King of Fighters 2003", system: "Neo Geo", bios: true },
  { id: "garou", name: "Garou: Mark of the Wolves", system: "Neo Geo", bios: true },
  { id: "samsho", name: "Samurai Shodown", system: "Neo Geo", bios: true },
  { id: "samsho2", name: "Samurai Shodown II", system: "Neo Geo", bios: true },
  { id: "samsho3", name: "Samurai Shodown III", system: "Neo Geo", bios: true },
  { id: "samsho4", name: "Samurai Shodown IV", system: "Neo Geo", bios: true },
  { id: "samsho5", name: "Samurai Shodown V", system: "Neo Geo", bios: true },
  { id: "fatfury2", name: "Fatal Fury 2", system: "Neo Geo", bios: true },
  { id: "fatfursp", name: "Fatal Fury Special", system: "Neo Geo", bios: true },
  { id: "lastblad", name: "The Last Blade", system: "Neo Geo", bios: true },
  { id: "lastbld2", name: "The Last Blade 2", system: "Neo Geo", bios: true },
  { id: "sf2", name: "Street Fighter II", system: "CPS-1", bios: false },
  { id: "sf2ce", name: "Street Fighter II' Champion Edition", system: "CPS-1", bios: false },
  { id: "ssf2", name: "Super Street Fighter II", system: "CPS-2", bios: false },
  { id: "ssf2t", name: "Super Street Fighter II Turbo", system: "CPS-2", bios: false },
  { id: "sfa", name: "Street Fighter Alpha", system: "CPS-2", bios: false },
  { id: "sfa2", name: "Street Fighter Alpha 2", system: "CPS-2", bios: false },
  { id: "sfa3", name: "Street Fighter Alpha 3", system: "CPS-2", bios: false },
  { id: "xmvsf", name: "X-Men vs. Street Fighter", system: "CPS-2", bios: false },
  { id: "mvsc", name: "Marvel vs. Capcom", system: "CPS-2", bios: false },
  { id: "mshvsf", name: "Marvel Super Heroes vs. Street Fighter", system: "CPS-2", bios: false },
  { id: "vsav", name: "Vampire Savior", system: "CPS-2", bios: false },
  { id: "dstlk", name: "Darkstalkers", system: "CPS-2", bios: false },
];

export function gameById(id: string): ArcadeGame | undefined {
  return ARCADE_GAMES.find((game) => game.id === id);
}

export function driverFromFileName(name: string): string {
  return name.replace(/^.*[\\/]/, "").replace(/\.(zip|7z)$/i, "").toLowerCase();
}
