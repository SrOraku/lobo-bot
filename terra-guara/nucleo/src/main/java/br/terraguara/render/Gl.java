package br.terraguara.render;

import java.nio.ByteBuffer;

/**
 * A parte do OpenGL ES 3.0 que o jogo usa. O aplicativo Android liga cada comando ao GLES30.
 */
public interface Gl {
    int VERTEX_SHADER = 0x8B31, FRAGMENT_SHADER = 0x8B30;
    int ARRAY_BUFFER = 0x8892, ELEMENT_ARRAY_BUFFER = 0x8893, STATIC_DRAW = 0x88E4, STREAM_DRAW = 0x88E0;
    int TEXTURE_2D = 0x0DE1, TEXTURE_2D_ARRAY = 0x8C1A;
    int TEXTURE_MIN_FILTER = 0x2801, TEXTURE_MAG_FILTER = 0x2800, TEXTURE_WRAP_S = 0x2802, TEXTURE_WRAP_T = 0x2803, TEXTURE_MAX_LEVEL = 0x813D;
    int TEXTURE_COMPARE_MODE = 0x884C, TEXTURE_COMPARE_FUNC = 0x884D, COMPARE_REF_TO_TEXTURE = 0x884E;
    int NEAREST = 0x2600, LINEAR = 0x2601, NEAREST_MIPMAP_LINEAR = 0x2702, LINEAR_MIPMAP_LINEAR = 0x2703, REPEAT = 0x2901, CLAMP = 0x812F;
    int RGBA = 0x1908, RGBA8 = 0x8058, RED = 0x1903, R8 = 0x8229, RGB = 0x1907;
    int DEPTH_COMPONENT = 0x1902, DEPTH_COMPONENT16 = 0x81A5, DEPTH_COMPONENT24 = 0x81A6;
    int BYTE = 0x1400, UBYTE = 0x1401, SHORT = 0x1402, USHORT = 0x1403, INT = 0x1404, UINT = 0x1405, FLOAT = 0x1406;
    int TRIANGLES = 4, TRIANGLE_STRIP = 5, LINES = 1;
    int DEPTH_TEST = 0x0B71, CULL_FACE = 0x0B44, BLEND = 0x0BE2, SCISSOR_TEST = 0x0C11, POLYGON_OFFSET_FILL = 0x8037;
    int LESS = 0x0201, LEQUAL = 0x0203, ALWAYS = 0x0207, GEQUAL = 0x0206;
    int ZERO = 0, ONE = 1, SRC_ALPHA = 0x0302, ONE_MINUS_SRC_ALPHA = 0x0303, DST_COLOR = 0x0306, SRC_COLOR = 0x0300, ONE_MINUS_DST_COLOR = 0x0307,
            ONE_MINUS_SRC_COLOR = 0x0301;
    int COLOR_BUFFER_BIT = 0x4000, DEPTH_BUFFER_BIT = 0x0100;
    int FRAMEBUFFER = 0x8D40, COLOR_ATTACHMENT0 = 0x8CE0, DEPTH_ATTACHMENT = 0x8D00, FRAMEBUFFER_COMPLETE = 0x8CD5, RENDERBUFFER = 0x8D41;
    int FRONT = 0x0404, BACK = 0x0405;
    int RENDERER = 0x1F01, VERSION = 0x1F02, MAX_ARRAY_TEXTURE_LAYERS = 0x88FF, MAX_TEXTURE_SIZE = 0x0D33;

    /** Primeiras linhas de todo sombreador: versão e precisão. */
    String cabecalho(boolean fragmento);

    int createShader(int tipo);

    void shaderSource(int s, String fonte);

    /** Compila e devolve o registro de erros, ou null se deu certo. */
    String compileShader(int s);

    void deleteShader(int s);

    int createProgram();

    void attachShader(int p, int s);

    /** Liga o programa e devolve o registro de erros, ou null se deu certo. */
    String linkProgram(int p);

    void useProgram(int p);

    int getUniformLocation(int p, String nome);

    void uniform1i(int l, int v);

    void uniform1f(int l, float v);

    void uniform2f(int l, float a, float b);

    void uniform3f(int l, float a, float b, float c);

    void uniform4f(int l, float a, float b, float c, float d);

    void uniform4fv(int l, int qtd, float[] v);

    void uniformMatrix4fv(int l, int qtd, float[] v);

    int genBuffer();

    void bindBuffer(int alvo, int b);

    void bufferData(int alvo, int bytes, ByteBuffer dados, int uso);

    void bufferSubData(int alvo, int onde, int bytes, ByteBuffer dados);

    void deleteBuffer(int b);

    int genVertexArray();

    void bindVertexArray(int v);

    void deleteVertexArray(int v);

    void enableVertexAttribArray(int i);

    void vertexAttribPointer(int i, int tam, int tipo, boolean normalizado, int passo, int onde);

    void vertexAttribIPointer(int i, int tam, int tipo, int passo, int onde);

    void activeTexture(int unidade);

    int genTexture();

    void bindTexture(int alvo, int t);

    void texParameteri(int alvo, int nome, int v);

    void texImage2D(int alvo, int nivel, int interno, int l, int a, int formato, int tipo, ByteBuffer dados);

    void texImage3D(int alvo, int nivel, int interno, int l, int a, int p, int formato, int tipo, ByteBuffer dados);

    void deleteTexture(int t);

    int genFramebuffer();

    void bindFramebuffer(int alvo, int f);

    void framebufferTexture2D(int alvo, int anexo, int tipo, int t, int nivel);

    void framebufferRenderbuffer(int alvo, int anexo, int tipo, int r);

    int checkFramebufferStatus(int alvo);

    void deleteFramebuffer(int f);

    int genRenderbuffer();

    void bindRenderbuffer(int alvo, int r);

    void renderbufferStorage(int alvo, int formato, int l, int a);

    void deleteRenderbuffer(int r);

    /** Libera a placa de vídeo de guardar a profundidade, que não será mais usada: poupa memória e bateria. */
    void invalidateDepth();

    void drawBuffersNone();

    void drawElements(int modo, int qtd, int tipo, int onde);

    void drawArrays(int modo, int primeiro, int qtd);

    void enable(int o);

    void disable(int o);

    void blendFunc(int a, int b);

    void blendFuncSeparate(int a, int b, int c, int d);

    void depthMask(boolean v);

    void depthFunc(int f);

    void colorMask(boolean v);

    void cullFace(int f);

    void polygonOffset(float a, float b);

    void viewport(int x, int y, int l, int a);

    void scissor(int x, int y, int l, int a);

    void clearColor(float r, float g, float b, float a);

    void clear(int m);

    int getInteger(int nome);

    String getString(int nome);

    int getError();

    /** Lê a imagem da tela em RGBA, de baixo para cima. */
    void readPixels(int x, int y, int l, int a, ByteBuffer saida);
}
