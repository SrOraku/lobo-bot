package br.terraguara.android;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.os.Process;
import android.util.Log;
import br.terraguara.som.Audio;

/** Leva o som do jogo ao alto-falante, na taxa própria do aparelho, para responder rápido. */
final class SaidaDeSom extends Thread {
    private static final int QUADROS = 512;
    private final Audio audio;
    private final int taxa;
    private boolean tocando = true;

    SaidaDeSom(Context c, Audio audio) {
        super("som");
        this.audio = audio;
        AudioManager m = c.getSystemService(AudioManager.class);
        String t = m == null ? null : m.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE);
        taxa = t == null ? 48000 : Integer.parseInt(t);
        audio.taxaDeSaida(taxa);
        setDaemon(true);
    }

    /** Para de gastar bateria enquanto o jogo está fora da tela. */
    synchronized void tocar(boolean sim) {
        tocando = sim;
        notifyAll();
    }

    private synchronized boolean esperar(AudioTrack t) throws InterruptedException {
        if (tocando) return !audio.fechado();
        t.pause();
        t.flush();
        while (!tocando && !audio.fechado()) wait(500);
        t.play();
        return !audio.fechado();
    }

    @Override
    public void run() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
        int minimo = AudioTrack.getMinBufferSize(taxa, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack t;
        try {
            t = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(taxa).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_STEREO).build())
                .setBufferSizeInBytes(Math.max(minimo, QUADROS * 4 * 4))
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
                .build();
        } catch (UnsupportedOperationException | IllegalArgumentException e) {
            Log.w("TerraGuara", "Sem saída de som", e);
            return;
        }
        try {
            short[] s = new short[QUADROS * 2];
            t.play();
            while (esperar(t)) {
                audio.misturar(s, QUADROS);
                if (t.write(s, 0, s.length) < 0) break;
            }
        } catch (InterruptedException | IllegalStateException e) {
            Log.w("TerraGuara", "O som parou", e);
        } finally {
            t.release();
        }
    }
}
