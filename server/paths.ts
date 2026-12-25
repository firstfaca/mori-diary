import path from "node:path";

export interface StoragePaths {
  rootDirectory: string;
  dataDirectory: string;
  backupDirectory: string;
  databasePath: string;
}

export function resolveStoragePaths(
  overrideRoot = process.env.MORI_DATA_DIR,
): StoragePaths {
  const rootDirectory = path.resolve(overrideRoot || process.cwd());
  const dataDirectory = path.join(rootDirectory, "data");
  const backupDirectory = path.join(rootDirectory, "backups");

  return {
    rootDirectory,
    dataDirectory,
    backupDirectory,
    databasePath: path.join(dataDirectory, "mori.db"),
  };
}

export function resolveStoragePathsForDatabase(
  databasePath: string,
): StoragePaths {
  const resolvedDatabasePath = path.resolve(databasePath);
  const dataDirectory = path.dirname(resolvedDatabasePath);
  const parentName = path.basename(dataDirectory).toLocaleLowerCase();

  let backupDirectory: string;
  if (parentName === "backups") {
    backupDirectory = dataDirectory;
  } else if (parentName === "data") {
    backupDirectory = path.join(path.dirname(dataDirectory), "backups");
  } else {
    backupDirectory = path.join(dataDirectory, "backups");
  }

  return {
    rootDirectory: dataDirectory,
    dataDirectory,
    backupDirectory,
    databasePath: resolvedDatabasePath,
  };
}
