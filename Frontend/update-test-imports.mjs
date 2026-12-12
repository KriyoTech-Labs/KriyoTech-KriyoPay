import fs from 'fs';
import path from 'path';

const srcDir = 'E:/Companies_Work/GearLogic_Automation/Projects/KriyoTech-CollectFlow/Frontend/src';

// Find all test files
function findTestFiles(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...findTestFiles(fullPath));
    } else if (entry.name.endsWith('.test.tsx') || entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

const testFiles = findTestFiles(srcDir);

for (const file of testFiles) {
  let content = fs.readFileSync(file, 'utf8');
  
  // Check if file imports from @testing-library/react
  const importRegex = /from\s+["']@testing-library\/react["']/g;
  if (!importRegex.test(content)) {
    continue;
  }
  
  // Replace imports from @testing-library/react with @/test/test-utils
  // Handle various import patterns
  content = content.replace(
    /import\s+\{([^}]+)\}\s+from\s+["']@testing-library\/react["'];?/g,
    (match, imports) => {
      // Check if already importing from test-utils
      if (match.includes('@/test/test-utils')) {
        return match;
      }
      return `import {${imports}} from "@/test/test-utils";`;
    }
  );
  
  content = content.replace(
    /import\s+\*\s+as\s+(\w+)\s+from\s+["']@testing-library\/react["'];?/g,
    'import * as $1 from "@/test/test-utils";'
  );
  
  content = content.replace(
    /import\s+(\w+)\s+from\s+["']@testing-library\/react["'];?/g,
    'import $1 from "@/test/test-utils";'
  );
  
  // Also handle default imports
  content = content.replace(
    /import\s+["']@testing-library\/react["'];?/g,
    'import "@/test/test-utils";'
  );
  
  // Write back if changed
  if (content !== fs.readFileSync(file, 'utf8')) {
    fs.writeFileSync(file, content);
    console.log(`Updated: ${file}`);
  }
}

console.log('Done updating test imports');