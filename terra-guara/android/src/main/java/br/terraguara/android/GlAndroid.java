package br.terraguara.android;

import android.opengl.GLES30;
import br.terraguara.render.Gl;
import java.nio.ByteBuffer;


/** Liga a interface gráfica do jogo ao OpenGL ES 3.0 do celular. */
final class GlAndroid implements Gl {
    private static final int[] NENHUM = {GLES30.GL_NONE}, PROFUNDIDADE = {GLES30.GL_DEPTH_ATTACHMENT}, PROFUNDIDADE_DA_TELA = {GLES30.GL_DEPTH};
    private final int[] um = new int[1];

    @Override
    public String cabecalho(boolean fragmento) {
        return fragmento
            ? "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision mediump sampler2D;\nprecision mediump sampler2DArray;\nprecision mediump sampler2DShadow;\n"
            : "#version 300 es\nprecision highp float;\nprecision highp int;\nprecision mediump sampler2D;\nprecision mediump sampler2DArray;\n";
    }

    @Override
    public int createShader(int tipo) {
        return GLES30.glCreateShader(tipo);
    }

    @Override
    public void shaderSource(int s, String fonte) {
        GLES30.glShaderSource(s, fonte);
    }

    @Override
    public String compileShader(int s) {
        GLES30.glCompileShader(s);
        GLES30.glGetShaderiv(s, GLES30.GL_COMPILE_STATUS, um, 0);
        return um[0] != 0 ? null : GLES30.glGetShaderInfoLog(s);
    }

    @Override
    public void deleteShader(int s) {
        GLES30.glDeleteShader(s);
    }

    @Override
    public int createProgram() {
        return GLES30.glCreateProgram();
    }

    @Override
    public void attachShader(int p, int s) {
        GLES30.glAttachShader(p, s);
    }

    @Override
    public String linkProgram(int p) {
        GLES30.glLinkProgram(p);
        GLES30.glGetProgramiv(p, GLES30.GL_LINK_STATUS, um, 0);
        return um[0] != 0 ? null : GLES30.glGetProgramInfoLog(p);
    }

    @Override
    public void useProgram(int p) {
        GLES30.glUseProgram(p);
    }

    @Override
    public int getUniformLocation(int p, String nome) {
        return GLES30.glGetUniformLocation(p, nome);
    }

    @Override
    public void uniform1i(int l, int v) {
        GLES30.glUniform1i(l, v);
    }

    @Override
    public void uniform1f(int l, float v) {
        GLES30.glUniform1f(l, v);
    }

    @Override
    public void uniform2f(int l, float a, float b) {
        GLES30.glUniform2f(l, a, b);
    }

    @Override
    public void uniform3f(int l, float a, float b, float c) {
        GLES30.glUniform3f(l, a, b, c);
    }

    @Override
    public void uniform4f(int l, float a, float b, float c, float d) {
        GLES30.glUniform4f(l, a, b, c, d);
    }

    @Override
    public void uniform4fv(int l, int qtd, float[] v) {
        GLES30.glUniform4fv(l, qtd, v, 0);
    }

    @Override
    public void uniformMatrix4fv(int l, int qtd, float[] v) {
        GLES30.glUniformMatrix4fv(l, qtd, false, v, 0);
    }

    @Override
    public int genBuffer() {
        GLES30.glGenBuffers(1, um, 0);
        return um[0];
    }

    @Override
    public void bindBuffer(int alvo, int b) {
        GLES30.glBindBuffer(alvo, b);
    }

    @Override
    public void bufferData(int alvo, int bytes, ByteBuffer dados, int uso) {
        GLES30.glBufferData(alvo, bytes, dados, uso);
    }

    @Override
    public void bufferSubData(int alvo, int onde, int bytes, ByteBuffer dados) {
        GLES30.glBufferSubData(alvo, onde, bytes, dados);
    }

    @Override
    public void deleteBuffer(int b) {
        um[0] = b;
        GLES30.glDeleteBuffers(1, um, 0);
    }

    @Override
    public int genVertexArray() {
        GLES30.glGenVertexArrays(1, um, 0);
        return um[0];
    }

    @Override
    public void bindVertexArray(int v) {
        GLES30.glBindVertexArray(v);
    }

    @Override
    public void deleteVertexArray(int v) {
        um[0] = v;
        GLES30.glDeleteVertexArrays(1, um, 0);
    }

    @Override
    public void enableVertexAttribArray(int i) {
        GLES30.glEnableVertexAttribArray(i);
    }

    @Override
    public void vertexAttribPointer(int i, int tam, int tipo, boolean normalizado, int passo, int onde) {
        GLES30.glVertexAttribPointer(i, tam, tipo, normalizado, passo, onde);
    }

    @Override
    public void vertexAttribIPointer(int i, int tam, int tipo, int passo, int onde) {
        GLES30.glVertexAttribIPointer(i, tam, tipo, passo, onde);
    }

    @Override
    public void activeTexture(int unidade) {
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0 + unidade);
    }

    @Override
    public int genTexture() {
        GLES30.glGenTextures(1, um, 0);
        return um[0];
    }

    @Override
    public void bindTexture(int alvo, int t) {
        GLES30.glBindTexture(alvo, t);
    }

    @Override
    public void texParameteri(int alvo, int nome, int v) {
        GLES30.glTexParameteri(alvo, nome, v);
    }

    @Override
    public void texImage2D(int alvo, int nivel, int interno, int l, int a, int formato, int tipo, ByteBuffer dados) {
        GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1);
        GLES30.glTexImage2D(alvo, nivel, interno, l, a, 0, formato, tipo, dados);
    }

    @Override
    public void texImage3D(int alvo, int nivel, int interno, int l, int a, int p, int formato, int tipo, ByteBuffer dados) {
        GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1);
        GLES30.glTexImage3D(alvo, nivel, interno, l, a, p, 0, formato, tipo, dados);
    }

    @Override
    public void deleteTexture(int t) {
        um[0] = t;
        GLES30.glDeleteTextures(1, um, 0);
    }

    @Override
    public int genFramebuffer() {
        GLES30.glGenFramebuffers(1, um, 0);
        return um[0];
    }

    @Override
    public void bindFramebuffer(int alvo, int f) {
        GLES30.glBindFramebuffer(alvo, f);
    }

    @Override
    public void framebufferTexture2D(int alvo, int anexo, int tipo, int t, int nivel) {
        GLES30.glFramebufferTexture2D(alvo, anexo, tipo, t, nivel);
    }

    @Override
    public void framebufferRenderbuffer(int alvo, int anexo, int tipo, int r) {
        GLES30.glFramebufferRenderbuffer(alvo, anexo, tipo, r);
    }

    @Override
    public int checkFramebufferStatus(int alvo) {
        return GLES30.glCheckFramebufferStatus(alvo);
    }

    @Override
    public void deleteFramebuffer(int f) {
        um[0] = f;
        GLES30.glDeleteFramebuffers(1, um, 0);
    }

    @Override
    public int genRenderbuffer() {
        GLES30.glGenRenderbuffers(1, um, 0);
        return um[0];
    }

    @Override
    public void bindRenderbuffer(int alvo, int r) {
        GLES30.glBindRenderbuffer(alvo, r);
    }

    @Override
    public void renderbufferStorage(int alvo, int formato, int l, int a) {
        GLES30.glRenderbufferStorage(alvo, formato, l, a);
    }

    @Override
    public void deleteRenderbuffer(int r) {
        um[0] = r;
        GLES30.glDeleteRenderbuffers(1, um, 0);
    }

    @Override
    public void invalidateDepth() {
        // Avisa a placa que a profundidade não precisa ir para a memória: economiza bateria.
        GLES30.glGetIntegerv(GLES30.GL_FRAMEBUFFER_BINDING, um, 0);
        GLES30.glInvalidateFramebuffer(GLES30.GL_FRAMEBUFFER, 1, um[0] == 0 ? PROFUNDIDADE_DA_TELA : PROFUNDIDADE, 0);
    }

    @Override
    public void drawBuffersNone() {
        GLES30.glDrawBuffers(1, NENHUM, 0);
        GLES30.glReadBuffer(GLES30.GL_NONE);
    }

    @Override
    public void drawElements(int modo, int qtd, int tipo, int onde) {
        GLES30.glDrawElements(modo, qtd, tipo, onde);
    }

    @Override
    public void drawArrays(int modo, int primeiro, int qtd) {
        GLES30.glDrawArrays(modo, primeiro, qtd);
    }

    @Override
    public void enable(int o) {
        GLES30.glEnable(o);
    }

    @Override
    public void disable(int o) {
        GLES30.glDisable(o);
    }

    @Override
    public void blendFunc(int a, int b) {
        GLES30.glBlendFunc(a, b);
    }

    @Override
    public void blendFuncSeparate(int a, int b, int c, int d) {
        GLES30.glBlendFuncSeparate(a, b, c, d);
    }

    @Override
    public void depthMask(boolean v) {
        GLES30.glDepthMask(v);
    }

    @Override
    public void depthFunc(int f) {
        GLES30.glDepthFunc(f);
    }

    @Override
    public void colorMask(boolean v) {
        GLES30.glColorMask(v, v, v, v);
    }

    @Override
    public void cullFace(int f) {
        GLES30.glCullFace(f);
    }

    @Override
    public void polygonOffset(float a, float b) {
        GLES30.glPolygonOffset(a, b);
    }

    @Override
    public void viewport(int x, int y, int l, int a) {
        GLES30.glViewport(x, y, l, a);
    }

    @Override
    public void scissor(int x, int y, int l, int a) {
        GLES30.glScissor(x, y, l, a);
    }

    @Override
    public void clearColor(float r, float g, float b, float a) {
        GLES30.glClearColor(r, g, b, a);
    }

    @Override
    public void clear(int m) {
        GLES30.glClear(m);
    }

    @Override
    public int getInteger(int nome) {
        GLES30.glGetIntegerv(nome, um, 0);
        return um[0];
    }

    @Override
    public String getString(int nome) {
        return GLES30.glGetString(nome);
    }

    @Override
    public int getError() {
        return GLES30.glGetError();
    }

    @Override
    public void readPixels(int x, int y, int l, int a, ByteBuffer saida) {
        GLES30.glPixelStorei(GLES30.GL_PACK_ALIGNMENT, 1);
        GLES30.glReadPixels(x, y, l, a, GLES30.GL_RGBA, GLES30.GL_UNSIGNED_BYTE, saida);
    }
}
