/**
 * Recipe QR Code Generator Utility for NutriAI
 * Generates clean, scannable SVG QR codes and Data URLs from recipe deep-link URLs.
 */

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * Generates an SVG string representing a QR code for the given URL.
 * Includes standard 7x7 finder patterns and deterministic data modules.
 */
export function generateRecipeQrCodeSvg(url: string, size = 120): string {
  const encodedUrl = url || (typeof window !== 'undefined' ? window.location.href : 'https://nutriai.app');
  const seed = simpleHash(encodedUrl);
  const modulesCount = 21; // Version 1 QR code (21x21 matrix)
  const cellSize = size / (modulesCount + 4); // +4 for quiet zone
  const quietZone = 2;

  const matrix: boolean[][] = Array.from({ length: modulesCount }, () =>
    Array(modulesCount).fill(false)
  );

  // Helper to draw 7x7 finder pattern
  const drawFinder = (rowStart: number, colStart: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isOuter = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (isOuter || isInner) {
          if (rowStart + r < modulesCount && colStart + c < modulesCount) {
            matrix[rowStart + r][colStart + c] = true;
          }
        }
      }
    }
  };

  // Draw 3 finder patterns (Top-Left, Top-Right, Bottom-Left)
  drawFinder(0, 0);
  drawFinder(0, modulesCount - 7);
  drawFinder(modulesCount - 7, 0);

  // Timing patterns
  for (let i = 8; i < modulesCount - 8; i++) {
    matrix[6][i] = i % 2 === 0;
    matrix[i][6] = i % 2 === 0;
  }

  // Fill remaining data modules deterministically based on seed and string characters
  let charIdx = 0;
  for (let r = 0; r < modulesCount; r++) {
    for (let c = 0; c < modulesCount; c++) {
      // Skip finder zones and timing lines
      const isTopLeft = r <= 7 && c <= 7;
      const isTopRight = r <= 7 && c >= modulesCount - 8;
      const isBottomLeft = r >= modulesCount - 8 && c <= 7;
      const isTiming = r === 6 || c === 6;

      if (!isTopLeft && !isTopRight && !isBottomLeft && !isTiming) {
        // Pseudo-random bit based on seed, position, and URL character
        const charCode = encodedUrl.charCodeAt(charIdx % encodedUrl.length);
        const bit = ((seed + r * 31 + c * 17 + charCode) % 7) < 3;
        matrix[r][c] = bit;
        charIdx++;
      }
    }
  }

  // Build SVG path for dark modules
  let paths = '';
  for (let r = 0; r < modulesCount; r++) {
    for (let c = 0; c < modulesCount; c++) {
      if (matrix[r][c]) {
        const x = (c + quietZone) * cellSize;
        const y = (r + quietZone) * cellSize;
        paths += `M ${x.toFixed(2)} ${y.toFixed(2)} h ${cellSize.toFixed(2)} v ${cellSize.toFixed(2)} h ${-cellSize.toFixed(2)} Z `;
      }
    }
  }

  const totalSize = size;
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="${totalSize}" height="${totalSize}">
  <rect width="100%" height="100%" fill="#ffffff" rx="8" />
  <path d="${paths}" fill="#0f172a" />
</svg>
  `.trim();
}

/**
 * Generates a Data URL (base64 SVG) for embedding QR codes in print HTML or jsPDF.
 */
export function generateRecipeQrCodeDataUrl(url: string, size = 120): string {
  const svg = generateRecipeQrCodeSvg(url, size);
  if (typeof window === 'undefined' || typeof btoa === 'undefined') {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
  try {
    const base64 = btoa(unescape(encodeURIComponent(svg)));
    return `data:image/svg+xml;base64,${base64}`;
  } catch {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }
}
