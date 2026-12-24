// Cria o projeto Android do Capacitor e aplica: tela deitada, Android 8+, tela cheia, versão e ícone da coroa.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const raiz = path.dirname(fileURLToPath(import.meta.url));
const and = path.join(raiz, 'android');
const rodar = (cmd) => execSync(cmd, { cwd: raiz, stdio: 'inherit' });
if (!fs.existsSync(and)) rodar('npx cap add android');
rodar('npx cap sync android');

function trocar(arquivo, de, para) {
  const alvo = path.join(and, arquivo);
  const antes = fs.readFileSync(alvo, 'utf8');
  if (antes.includes(para)) return;
  const depois = antes.replace(de, para);
  if (depois === antes) throw new Error(`Não achei o trecho esperado em ${arquivo}`);
  fs.writeFileSync(alvo, depois);
}
const versao = JSON.parse(fs.readFileSync(path.join(raiz, 'package.json'), 'utf8')).version;
const [a, b, c] = versao.split('.').map(Number);
trocar('variables.gradle', /minSdkVersion = \d+/, 'minSdkVersion = 26');
trocar('app/build.gradle', /versionCode \d+/, `versionCode ${a * 10000 + b * 100 + c}`);
trocar('app/build.gradle', /versionName "[^"]*"/, `versionName "${versao}"`);
trocar('app/src/main/AndroidManifest.xml', 'android:launchMode="singleTask"', 'android:screenOrientation="sensorLandscape" android:launchMode="singleTask"');

const res = path.join(and, 'app/src/main/res');
const vetor = (corpo) => `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
${corpo}</vector>
`;
const forma = (cor, d) => `  <path android:fillColor="${cor}" android:pathData="${d}"/>\n`;
const bola = (cor, x, y, r) => forma(cor, `M${x - r},${y}a${r},${r} 0,1 0,${2 * r} 0a${r},${r} 0,1 0,${-2 * r} 0`);
fs.writeFileSync(path.join(res, 'drawable/ic_coroa.xml'), vetor(
  forma('#FFD166', 'M29,70 L25,41 L40,53 L54,33 L68,53 L83,41 L79,70 Z') + forma('#E9A92F', 'M54,33 L68,53 L83,41 L79,70 L54,70 Z')
  + forma('#C9821A', 'M29,72 L79,72 L78,79 L30,79 Z') + bola('#FFF3D6', 25, 39, 4) + bola('#FFF3D6', 54, 30, 5) + bola('#FFF3D6', 83, 39, 4)
  + bola('#C4281C', 54, 61, 5) + bola('#1F9E89', 40, 63, 3.4) + bola('#1F9E89', 68, 63, 3.4)));
const adaptativo = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/ic_launcher_background"/>
  <foreground android:drawable="@drawable/ic_coroa"/>
</adaptive-icon>
`;
for (const nome of ['ic_launcher.xml', 'ic_launcher_round.xml']) fs.writeFileSync(path.join(res, 'mipmap-anydpi-v26', nome), adaptativo);
fs.writeFileSync(path.join(res, 'values/ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <color name="ic_launcher_background">#A33C28</color>\n</resources>\n');
// Tela de abertura: mesma coroa sobre a cor do jogo, no lugar do logotipo padrão.
for (const dir of fs.readdirSync(res).filter((n) => n.startsWith('drawable'))) fs.rmSync(path.join(res, dir, 'splash.png'), { force: true });
fs.writeFileSync(path.join(res, 'drawable/splash.xml'), `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/ic_launcher_background"/>
  <item android:drawable="@drawable/ic_coroa" android:gravity="center" android:width="160dp" android:height="160dp"/>
</layer-list>
`);
// Tela cheia: esconde barras do sistema.
const pacote = JSON.parse(fs.readFileSync(path.join(raiz, 'capacitor.config.json'), 'utf8')).appId;
fs.writeFileSync(path.join(and, 'app/src/main/java', ...pacote.split('.'), 'MainActivity.java'), `package ${pacote};

import android.os.Bundle;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle estado) {
        super.onCreate(estado);
        telaCheia();
    }

    @Override
    public void onWindowFocusChanged(boolean foco) {
        super.onWindowFocusChanged(foco);
        if (foco) telaCheia();
    }

    private void telaCheia() {
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
`);
console.log(`Projeto Android pronto, versão ${versao}.`);
