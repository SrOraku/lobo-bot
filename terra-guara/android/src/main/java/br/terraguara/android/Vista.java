package br.terraguara.android;

import android.content.Context;
import android.graphics.Rect;
import android.opengl.GLSurfaceView;
import android.os.Build;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.PointerIcon;
import br.terraguara.jogo.Jogo;
import java.util.List;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/** A tela do jogo: desenha numa thread própria e repassa os dedos. */
final class Vista extends GLSurfaceView implements GLSurfaceView.Renderer {
    private final Jogo jogo;
    private Runnable aoAbrir;

    /** {@code aoAbrir}: chamado uma vez, quando a primeira imagem do jogo já está na tela. */
    Vista(Context c, Jogo jogo, Runnable aoAbrir) {
        super(c);
        this.jogo = jogo;
        this.aoAbrir = aoAbrir;
        setEGLContextClientVersion(3);
        setEGLConfigChooser(8, 8, 8, 0, 24, 0);
        setPreserveEGLContextOnPause(true);
        setFocusable(true);
        setFocusableInTouchMode(true);
        setRenderer(this);
    }

    // ------------------------------------------------------------------ desenho

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        jogo.iniciar();
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int l, int a) {
        jogo.redimensionar(l, a);
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        jogo.quadro();
        if (aoAbrir != null && jogo.pronto()) {
            post(aoAbrir);
            aoAbrir = null;
        }
    }

    @Override
    protected void onLayout(boolean mudou, int e, int c, int d, int b) {
        super.onLayout(mudou, e, c, d, b);
        // Arrastar a partir da beirada anda e olha; não pode ser confundido com o gesto de voltar.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) setSystemGestureExclusionRects(List.of(new Rect(0, 0, d - e, b - c)));
    }

    // ------------------------------------------------------------------ dedos

    @Override
    public boolean performClick() {
        return super.performClick();
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (e.isFromSource(InputDevice.SOURCE_MOUSE) && e.getToolType(0) == MotionEvent.TOOL_TYPE_MOUSE) return mouse(e);
        int i = e.getActionIndex();
        switch (e.getActionMasked()) {
            case MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                jogo.usarToque(true);
                requestUnbufferedDispatch(e);
                jogo.dedoDesceu(e.getPointerId(i), e.getX(i), e.getY(i));
            }
            case MotionEvent.ACTION_MOVE -> {
                for (int k = 0; k < e.getPointerCount(); k++) jogo.dedoMoveu(e.getPointerId(k), e.getX(k), e.getY(k));
            }
            case MotionEvent.ACTION_UP -> {
                jogo.dedoSubiu(e.getPointerId(i), false);
                performClick();
            }
            case MotionEvent.ACTION_POINTER_UP -> jogo.dedoSubiu(e.getPointerId(i), Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && (e.getFlags() & MotionEvent.FLAG_CANCELED) != 0);
            case MotionEvent.ACTION_CANCEL -> {
                for (int k = 0; k < e.getPointerCount(); k++) jogo.dedoSubiu(e.getPointerId(k), true);
            }
            default -> {
                return super.onTouchEvent(e);
            }
        }
        return true;
    }

    // ------------------------------------------------------------------ mouse ligado ao celular

    private int botoes;

    private boolean mouse(MotionEvent e) {
        jogo.usarToque(false);
        jogo.mouseEm(e.getX(), e.getY());
        botoes(e.getButtonState());
        return true;
    }

    private void botoes(int agora) {
        for (int b = 0; b < 3; b++) {
            int m = b == 0 ? MotionEvent.BUTTON_PRIMARY : b == 1 ? MotionEvent.BUTTON_SECONDARY : MotionEvent.BUTTON_TERTIARY;
            if ((agora & m) != (botoes & m)) jogo.mouseBotao(b, (agora & m) != 0);
        }
        botoes = agora;
    }

    @Override
    public boolean onGenericMotionEvent(MotionEvent e) {
        if (!e.isFromSource(InputDevice.SOURCE_MOUSE)) return super.onGenericMotionEvent(e);
        if (e.getActionMasked() == MotionEvent.ACTION_SCROLL) jogo.rolou(e.getAxisValue(MotionEvent.AXIS_VSCROLL));
        return mouse(e);
    }

    /** Com o mouse preso, só interessa o quanto ele andou. */
    @Override
    public boolean onCapturedPointerEvent(MotionEvent e) {
        if (e.getActionMasked() == MotionEvent.ACTION_SCROLL) jogo.rolou(e.getAxisValue(MotionEvent.AXIS_VSCROLL));
        else jogo.mouseAndou(e.getX(), e.getY());
        botoes(e.getButtonState());
        return true;
    }

    @Override
    public PointerIcon onResolvePointerIcon(MotionEvent e, int i) {
        return PointerIcon.getSystemIcon(getContext(), PointerIcon.TYPE_ARROW);
    }
}
