package br.terraguara.android;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.text.InputFilter;
import android.text.InputType;
import android.util.Log;
import android.view.DisplayCutout;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.RoundedCorner;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import br.terraguara.jogo.Jogo;
import br.terraguara.jogo.Plataforma;
import br.terraguara.jogo.Teclas;
import br.terraguara.mundo.Copia;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.function.Consumer;

/** O aplicativo: uma tela cheia deitada com o jogo dentro. */
public final class Principal extends Activity implements Plataforma {
    private Jogo jogo;
    private Vista vista;
    private SaidaDeSom som;
    private volatile int[] margens = new int[4];

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        if (estado != null) paraGuardar = estado.getString("paraGuardar");
        guardarFalhas();
        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams p = w.getAttributes();
        // 60 quadros constantes gastam menos bateria e esquentam menos do que 90 ou 120 oscilando.
        p.preferredRefreshRate = 60;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            p.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        w.setAttributes(p);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        jogo = new Jogo(new GlAndroid(), this);
        View abertura = new View(this);
        abertura.setBackgroundResource(R.drawable.abertura);
        vista = new Vista(this, jogo, () -> abertura.animate().alpha(0).setDuration(300).withEndAction(() -> abertura.setVisibility(View.GONE)));
        vista.setOnApplyWindowInsetsListener((v, i) -> {
            medirMargens(i);
            return i;
        });
        FrameLayout tela = new FrameLayout(this);
        tela.addView(vista);
        tela.addView(abertura);
        setContentView(tela);
        telaCheia();
        som = new SaidaDeSom(this, jogo.audio);
        som.start();
        mostrarFalhaAnterior();
    }

    @Override
    protected void onResume() {
        super.onResume();
        AudioManager m = getSystemService(AudioManager.class);
        // Quem já está ouvindo a própria música continua ouvindo; ficam só os efeitos do jogo.
        jogo.audio.calarMusica(m != null && m.isMusicActive());
        jogo.retomar();
        som.tocar(true);
        vista.onResume();
        telaCheia();
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Depois disto a thread de desenho está parada, e dá para gravar com calma.
        vista.onPause();
        jogo.suspender();
        som.tocar(false);
    }

    @Override
    protected void onDestroy() {
        jogo.encerrar();
        som.tocar(true);
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean foco) {
        super.onWindowFocusChanged(foco);
        if (foco) telaCheia();
    }

    /** Esconde as barras do sistema. */
    @SuppressWarnings("deprecation") // Android 10 e anteriores só têm o jeito antigo.
    private void telaCheia() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            w.setDecorFitsSystemWindows(false);
            WindowInsetsController c = w.getInsetsController();
            if (c == null) return;
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsets.Type.systemBars());
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    /** Descobre o que o furo da câmera e os cantos redondos escondem. */
    private void medirMargens(WindowInsets i) {
        int[] m = new int[4];
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            DisplayCutout f = i.getDisplayCutout();
            if (f != null) {
                m[0] = f.getSafeInsetLeft();
                m[1] = f.getSafeInsetTop();
                m[2] = f.getSafeInsetRight();
                m[3] = f.getSafeInsetBottom();
            }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            int raio = 0;
            for (int c = 0; c < 4; c++) {
                RoundedCorner r = i.getRoundedCorner(c);
                if (r != null) raio = Math.max(raio, r.getRadius());
            }
            m[0] = Math.max(m[0], raio * 3 / 10);
            m[2] = Math.max(m[2], raio * 3 / 10);
        }
        margens = m;
    }

    // ------------------------------------------------------------------ teclado ligado ao celular

    @Override
    public boolean onKeyDown(int codigo, KeyEvent e) {
        if (codigo == KeyEvent.KEYCODE_BACK) return true;
        int t = traduzir(codigo);
        if (t == 0 || !fisico(e)) return super.onKeyDown(codigo, e);
        jogo.usarToque(false);
        jogo.tecla(t, true);
        int c = e.getUnicodeChar();
        if (c > 31 && c < 65536) jogo.letra((char) c);
        return true;
    }

    @Override
    public boolean onKeyUp(int codigo, KeyEvent e) {
        if (codigo == KeyEvent.KEYCODE_BACK) {
            if (!e.isCanceled()) jogo.voltar();
            return true;
        }
        int t = traduzir(codigo);
        if (t == 0 || !fisico(e)) return super.onKeyUp(codigo, e);
        jogo.tecla(t, false);
        return true;
    }

    private static boolean fisico(KeyEvent e) {
        return e.getDevice() == null || !e.getDevice().isVirtual() || (e.getFlags() & KeyEvent.FLAG_SOFT_KEYBOARD) == 0;
    }

    private static int traduzir(int k) {
        if (k >= KeyEvent.KEYCODE_A && k <= KeyEvent.KEYCODE_Z) return 'A' + k - KeyEvent.KEYCODE_A;
        if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_9) return '0' + k - KeyEvent.KEYCODE_0;
        return switch (k) {
            case KeyEvent.KEYCODE_ESCAPE -> Teclas.ESC;
            case KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_NUMPAD_ENTER -> Teclas.ENTER;
            case KeyEvent.KEYCODE_DEL -> Teclas.APAGAR;
            case KeyEvent.KEYCODE_SHIFT_LEFT, KeyEvent.KEYCODE_SHIFT_RIGHT -> Teclas.SHIFT;
            case KeyEvent.KEYCODE_CTRL_LEFT, KeyEvent.KEYCODE_CTRL_RIGHT -> Teclas.CTRL;
            case KeyEvent.KEYCODE_TAB -> Teclas.TAB;
            case KeyEvent.KEYCODE_SPACE -> Teclas.ESPACO;
            case KeyEvent.KEYCODE_DPAD_UP -> Teclas.CIMA;
            case KeyEvent.KEYCODE_DPAD_DOWN -> Teclas.BAIXO;
            case KeyEvent.KEYCODE_DPAD_LEFT -> Teclas.ESQUERDA;
            case KeyEvent.KEYCODE_DPAD_RIGHT -> Teclas.DIREITA;
            case KeyEvent.KEYCODE_SLASH -> '/';
            case KeyEvent.KEYCODE_F3 -> Teclas.F3;
            case KeyEvent.KEYCODE_F5 -> Teclas.F5;
            default -> 0;
        };
    }

    // ------------------------------------------------------------------ plataforma

    @Override
    public File pasta() {
        return getFilesDir();
    }

    @Override
    public boolean toque() {
        return true;
    }

    @Override
    public float densidade() {
        return getResources().getDisplayMetrics().density;
    }

    @Override
    public int[] margens() {
        return margens;
    }

    @Override
    public boolean pedirTexto(String titulo, String inicial, int maximo, Consumer<String> pronto) {
        runOnUiThread(() -> {
            if (isFinishing()) return;
            EditText campo = new EditText(this);
            campo.setSingleLine();
            campo.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
            campo.setImeOptions(EditorInfo.IME_FLAG_NO_EXTRACT_UI | EditorInfo.IME_FLAG_NO_FULLSCREEN | EditorInfo.IME_ACTION_DONE);
            campo.setFilters(new InputFilter[] {new InputFilter.LengthFilter(maximo)});
            campo.setText(inicial);
            campo.setSelection(campo.length());
            int m = Math.round(20 * densidade());
            FrameLayout caixa = new FrameLayout(this);
            caixa.setPadding(m, m / 3, m, 0);
            caixa.addView(campo);
            AlertDialog d = new AlertDialog.Builder(this, R.style.Caixa).setTitle(titulo).setView(caixa)
                .setPositiveButton(R.string.pronto, (x, b) -> pronto.accept(campo.getText().toString().trim())).setNegativeButton(R.string.cancelar, null).create();
            campo.setOnEditorActionListener((v, acao, e) -> {
                if (acao != EditorInfo.IME_ACTION_DONE && (e == null || e.getKeyCode() != KeyEvent.KEYCODE_ENTER)) return false;
                d.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
                return true;
            });
            if (d.getWindow() != null) d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
            d.show();
            campo.requestFocus();
        });
        return true;
    }

    @Override
    public void vibrar(int forca) {
        int tipo = forca <= 1 ? HapticFeedbackConstants.CLOCK_TICK : forca == 2 ? HapticFeedbackConstants.VIRTUAL_KEY : HapticFeedbackConstants.LONG_PRESS;
        vista.post(() -> vista.performHapticFeedback(tipo));
    }

    @Override
    public void prenderMouse(boolean preso) {
        vista.post(() -> {
            if (preso) vista.requestPointerCapture();
            else vista.releasePointerCapture();
        });
    }

    @Override
    public boolean modesto() {
        ActivityManager a = getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
        if (a != null) a.getMemoryInfo(m);
        return a == null || a.isLowRamDevice() || m.totalMem < 3_500_000_000L || Runtime.getRuntime().availableProcessors() < 6;
    }

    @Override
    public void sair() {
        runOnUiThread(this::finishAndRemoveTask);
    }

    // ------------------------------------------------------------------ cópia dos mundos

    private static final int GUARDAR = 1, TRAZER = 2;
    /** Pasta do mundo que vai ser copiado. Fica anotada para o caso de o Android fechar o jogo enquanto a pessoa escolhe onde guardar. */
    private String paraGuardar;

    @Override
    protected void onSaveInstanceState(Bundle estado) {
        super.onSaveInstanceState(estado);
        estado.putString("paraGuardar", paraGuardar);
    }

    @Override
    public void guardarCopia(File pasta, String nome) {
        runOnUiThread(() -> {
            paraGuardar = pasta.getPath();
            escolherArquivo(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/zip").putExtra(Intent.EXTRA_TITLE, getString(R.string.arquivo_da_copia, nome)), GUARDAR);
        });
    }

    @Override
    public void trazerCopia() {
        // Cada aplicativo de arquivos chama o zip de um jeito: aceita qualquer tipo, e quem confere o conteúdo é o jogo.
        runOnUiThread(() -> escolherArquivo(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*"), TRAZER));
    }

    @SuppressWarnings("deprecation") // O jeito novo exige a biblioteca AndroidX, que o jogo não usa.
    private void escolherArquivo(Intent i, int pedido) {
        try {
            startActivityForResult(i.addCategory(Intent.CATEGORY_OPENABLE), pedido);
        } catch (ActivityNotFoundException e) {
            jogo.recado(getString(R.string.sem_arquivos));
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resposta, Intent dados) {
        super.onActivityResult(pedido, resposta, dados);
        Uri onde = dados == null ? null : dados.getData();
        if (resposta != RESULT_OK || onde == null) return;
        String pasta = paraGuardar;
        jogo.recado(getString(pedido == GUARDAR ? R.string.guardando : R.string.trazendo));
        new Thread(() -> {
            if (pedido == GUARDAR && pasta != null) escreverCopia(new File(pasta), onde);
            else if (pedido == TRAZER) lerCopia(onde);
        }, "copia").start();
    }

    private void escreverCopia(File pasta, Uri onde) {
        try {
            try (OutputStream s = abrirParaEscrever(onde)) {
                Copia.guardar(pasta, s);
            }
            jogo.recado(getString(R.string.copia_guardada));
        } catch (IOException | RuntimeException e) {
            Log.w("TerraGuara", "Não consegui guardar a cópia", e);
            jogo.recado(e instanceof Copia.Recusada ? e.getMessage() : getString(R.string.copia_nao_guardada));
            try {
                DocumentsContract.deleteDocument(getContentResolver(), onde);
            } catch (FileNotFoundException | RuntimeException x) {
                Log.w("TerraGuara", "Sobrou um arquivo pela metade", x);
            }
        }
    }

    private OutputStream abrirParaEscrever(Uri onde) throws IOException {
        OutputStream s;
        try {
            s = getContentResolver().openOutputStream(onde, "wt");
        } catch (FileNotFoundException | RuntimeException e) {
            // Nem todo aplicativo de arquivos sabe esvaziar o arquivo ao abrir.
            s = getContentResolver().openOutputStream(onde, "w");
        }
        if (s == null) throw new IOException("O arquivo não abriu");
        return s;
    }

    private void lerCopia(Uri onde) {
        try (InputStream s = getContentResolver().openInputStream(onde)) {
            if (s == null) throw new IOException("O arquivo não abriu");
            File novo = Copia.trazer(s, jogo.pastaDosMundos());
            jogo.recado(getString(R.string.copia_chegou));
            jogo.mundoChegou(novo);
        } catch (IOException | RuntimeException e) {
            Log.w("TerraGuara", "Não consegui trazer a cópia", e);
            jogo.recado(e instanceof Copia.Recusada ? e.getMessage() : getString(R.string.copia_nao_chegou));
        }
    }

    // ------------------------------------------------------------------ falhas

    private File arquivoDeFalha() {
        return new File(getFilesDir(), "falha.txt");
    }

    /** Se o jogo fechar por erro, o motivo fica guardado para aparecer na próxima vez. */
    private void guardarFalhas() {
        Thread.UncaughtExceptionHandler antes = Thread.getDefaultUncaughtExceptionHandler();
        File f = arquivoDeFalha();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try (PrintWriter p = new PrintWriter(f, "UTF-8")) {
                p.println("Terra Guará " + Jogo.VERSAO + ", Android " + Build.VERSION.RELEASE + ", " + Build.MANUFACTURER + " " + Build.MODEL + ", thread " + t.getName());
                e.printStackTrace(p);
            } catch (IOException x) {
                Log.w("TerraGuara", "Não consegui guardar a falha", x);
            }
            if (antes != null) antes.uncaughtException(t, e);
        });
    }

    private void mostrarFalhaAnterior() {
        File f = arquivoDeFalha();
        if (!f.exists()) return;
        try {
            String s = new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
            Files.delete(f.toPath());
            new AlertDialog.Builder(this, R.style.Caixa).setTitle(R.string.falhou).setMessage(getString(R.string.falhou_texto) + "\n\n" + s.substring(0, Math.min(700, s.length())))
                .setPositiveButton(R.string.copiar, (d, b) -> {
                    ClipboardManager c = getSystemService(ClipboardManager.class);
                    if (c != null) c.setPrimaryClip(ClipData.newPlainText("Terra Guará", s));
                }).setNegativeButton(R.string.fechar, null).show();
        } catch (IOException e) {
            Log.w("TerraGuara", "Não consegui ler a falha anterior", e);
        }
    }
}
