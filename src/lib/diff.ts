export interface DiffLine {
  kind: "same" | "added" | "removed";
  text: string;
}

export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.replace(/\r\n/g, "\n").split("\n");
  const newLines = newText.replace(/\r\n/g, "\n").split("\n");

  const m = oldLines.length;
  const n = newLines.length;

  // Guard against extremely large inputs with a simple linear fallback
  if (m * n > 200_000) {
    const result: DiffLine[] = [];
    const maxLen = Math.max(m, n);
    for (let i = 0; i < maxLen; i += 1) {
      const a = oldLines[i];
      const b = newLines[i];
      if (a === b && a !== undefined) {
        result.push({ kind: "same", text: a });
      } else {
        if (a !== undefined) {
          result.push({ kind: "removed", text: a });
        }
        if (b !== undefined) {
          result.push({ kind: "added", text: b });
        }
      }
    }
    return result;
  }

  const dp: Uint16Array[] = Array.from(
    { length: m + 1 },
    () => new Uint16Array(n + 1),
  );

  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({ kind: "same", text: oldLines[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({ kind: "removed", text: oldLines[i] });
      i += 1;
    } else {
      result.push({ kind: "added", text: newLines[j] });
      j += 1;
    }
  }
  while (i < m) {
    result.push({ kind: "removed", text: oldLines[i] });
    i += 1;
  }
  while (j < n) {
    result.push({ kind: "added", text: newLines[j] });
    j += 1;
  }

  return result;
}
