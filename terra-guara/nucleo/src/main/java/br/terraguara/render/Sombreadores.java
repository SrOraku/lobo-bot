package br.terraguara.render;

/** Programas da placa de vídeo, escritos no que há de comum entre o GLSL ES 3.00 e o GLSL 3.30. */
final class Sombreadores {
    private Sombreadores() {}

    /** Cor do céu em uma direção. A névoa usa a mesma função, então o horizonte nunca tem emenda. */
    static final String CEU = """
        uniform vec3 uZenite, uHorizonte, uBrilho, uSol;
        uniform vec4 uNevoa;
        uniform vec3 uCorNevoa;
        vec3 gradiente(vec3 d) {
            float h = clamp(d.y, 0.0, 1.0);
            vec3 c = mix(uHorizonte, uZenite, 1.0 - (1.0 - h) * (1.0 - h) * (1.0 - h * 0.6));
            float s = max(dot(d, uSol), 0.0);
            c += uBrilho * (s * s * s * s * 0.42 + pow(s, 24.0) * 0.4) * (1.0 - h * 0.72);
            return c * uNevoa.w;
        }
        vec4 neblina(vec3 rel) {
            float d = length(rel), f = clamp((d - uNevoa.x) * uNevoa.y, 0.0, 1.0);
            if (uNevoa.z > 0.5) return vec4(uCorNevoa, 1.0 - (1.0 - f) * (1.0 - f));
            return vec4(gradiente(rel / max(d, 0.001)), f * f);
        }
        """;

    static final String LUZ = """
        uniform vec3 uCeu, uCorSol, uMinima, uLuzDir;
        uniform vec4 uPontos[4];
        uniform float uTempo;
        float curva(float l) { return l / (2.5 - 1.5 * l); }
        vec3 iluminar(vec3 rel, vec3 n, float ceu, float fogo) {
            float f = fogo;
            for (int i = 0; i < 4; i++) {
                if (uPontos[i].w <= 0.0) continue;
                vec3 d = uPontos[i].xyz - rel;
                float q = length(d);
                f = max(f, clamp(1.0 - q / uPontos[i].w, 0.0, 1.0) * (0.72 + 0.28 * clamp(dot(n, d) / max(q, 0.1) + 0.6, 0.0, 1.0)));
            }
            f = curva(f);
            float lado = 0.80 + 0.20 * n.y + 0.05 * abs(n.z);
            float c = curva(ceu);
            vec3 dia = uCeu * c * lado + uCorSol * max(dot(n, uLuzDir), 0.0) * smoothstep(0.62, 0.98, ceu);
            vec3 brasa = mix(vec3(1.0, 0.52, 0.22), vec3(1.0, 0.84, 0.60), f) * f * (1.02 + 0.14 * n.y);
            float claro = max(dia.r, max(dia.g, dia.b));
            return max(uMinima * lado, dia) + brasa * (1.0 - 0.60 * min(claro, 1.0));
        }
        """;

    static final String MUNDO_V = CEU + LUZ + """
        layout(location = 0) in ivec4 aPos;
        layout(location = 1) in vec4 aUvLuz;
        layout(location = 2) in vec4 aCor;
        uniform mat4 uVP;
        uniform vec3 uOrigem;
        uniform vec3 uBase;
        uniform float uVento;
        uniform float uSurge;
        uniform vec3 uPe;
        #ifdef LIVRE
        uniform mat4 uModelo;
        uniform vec3 uLuzFixa;
        uniform float uCamadaFixa;
        #endif
        #ifdef SOMBRAS
        uniform mat4 uSombraVP;
        out vec4 vSombra;
        out vec3 vDireta;
        #endif
        out vec3 vUv;
        out vec3 vTinta;
        out vec3 vLuz;
        out vec4 vNevoa;
        const vec3 NORMAIS[6] = vec3[6](vec3(-1.0, 0.0, 0.0), vec3(1.0, 0.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, -1.0), vec3(0.0, 0.0, 1.0));
        void main() {
            vec3 p = vec3(aPos.xyz) / 1024.0;
            int sinais = aPos.w;
            int camada = sinais & 511;
            int balanco = (sinais >> 9) & 3;
            vec3 n = NORMAIS[(sinais >> 11) & 7];
            bool brilha = ((sinais >> 14) & 1) == 1;
            vec2 uv = aUvLuz.xy / 32.0;
            float ceu = aUvLuz.z / 255.0, fogo = aUvLuz.w / 255.0;
        #ifdef LIVRE
            vec3 rel = (uModelo * vec4(p, 1.0)).xyz;
            n = normalize(mat3(uModelo) * n);
            ceu *= uLuzFixa.x;
            fogo = max(uLuzFixa.y, 0.0);
            if (uCamadaFixa >= 0.0) camada = int(uCamadaFixa);
        #else
            vec3 w = p + uBase;
            if (balanco != 0) {
                float t = uTempo * 1.25;
                vec2 v = vec2(sin(t * 1.7 + w.x * 0.9 + w.z * 0.7), cos(t * 1.3 + w.z * 1.1 + w.x * 0.4)) + 0.45 * vec2(sin(t * 3.7 + w.z * 2.3), cos(t * 4.1 + w.x * 1.9));
                float forca = balanco == 1 ? 0.065 : balanco == 2 ? 0.022 : 0.075;
                p.xz += v * forca * uVento;
                if (balanco == 2) p.y += v.x * 0.012 * uVento;
                if (balanco == 1) {
                    vec2 a = (p + uOrigem - uPe).xz;
                    float q = length(a), alto = abs(p.y + uOrigem.y - uPe.y - 0.6);
                    if (q < 0.95 && alto < 1.3) p.xz += a / max(q, 0.05) * (0.95 - q) * 0.45;
                }
            }
            vec3 rel = p + uOrigem;
        #endif
            if (camada < 4) camada = int(mod(uTempo * 9.0, 4.0));
            else if (camada == 4) uv += vec2(uTempo * 0.018, uTempo * 0.03);
            vUv = vec3(uv, float(camada));
            vTinta = aCor.rgb;
        #ifdef SOMBRAS
            vec3 inteira = iluminar(rel, n, ceu, fogo);
            float direta = max(dot(n, uLuzDir), 0.0) * smoothstep(0.62, 0.98, ceu);
            vDireta = brilha ? vec3(0.0) : uCorSol * direta * aCor.a;
            vLuz = brilha ? vec3(1.06) : inteira * aCor.a - vDireta;
            vSombra = uSombraVP * vec4(rel + n * 0.045, 1.0);
        #else
            vLuz = brilha ? vec3(1.06) : iluminar(rel, n, ceu, fogo) * aCor.a;
        #endif
            vNevoa = neblina(rel);
        #ifndef LIVRE
            vNevoa.a = max(vNevoa.a, 1.0 - uSurge);
        #endif
            gl_Position = uVP * vec4(rel, 1.0);
        }
        """;

    static final String MUNDO_F = """
        uniform sampler2DArray uTex;
        in vec3 vUv;
        in vec3 vTinta;
        in vec3 vLuz;
        in vec4 vNevoa;
        out vec4 cor;
        #ifdef LIVRE
        uniform vec4 uSobre;
        #endif
        #ifdef SOMBRAS
        uniform sampler2DShadow uMapa;
        in vec4 vSombra;
        in vec3 vDireta;
        float sol() {
            vec3 s = vSombra.xyz * 0.5 + 0.5;
            if (s.z > 1.0) return 1.0;
            vec2 b = abs(vSombra.xy);
            float fora = smoothstep(0.82, 0.98, max(b.x, b.y));
            float t = 0.0;
            const float e = 1.0 / 1536.0;
            t += texture(uMapa, vec3(s.xy + vec2(-e, -e * 0.4), s.z - 0.0006));
            t += texture(uMapa, vec3(s.xy + vec2(e, e * 0.4), s.z - 0.0006));
            t += texture(uMapa, vec3(s.xy + vec2(-e * 0.4, e), s.z - 0.0006));
            t += texture(uMapa, vec3(s.xy + vec2(e * 0.4, -e), s.z - 0.0006));
            return mix(t * 0.25, 1.0, fora);
        }
        #endif
        void main() {
            vec4 t = texture(uTex, vUv);
        #ifdef RACHA
            if (t.a < 0.35) discard;
            cor = vec4(0.03, 0.02, 0.02, 0.62 * (1.0 - vNevoa.a));
        #else
        #ifdef RECORTE
            if (t.a < 0.5) discard;
            vec3 c = t.rgb * vTinta;
        #else
            vec3 c = t.rgb * mix(vec3(1.0), vTinta, t.a);
        #endif
        #ifdef SOMBRAS
            c *= vLuz + vDireta * sol();
        #else
            c *= vLuz;
        #endif
        #ifdef LIVRE
            c = mix(c, uSobre.rgb, uSobre.a);
        #endif
            cor = vec4(mix(c, vNevoa.rgb, vNevoa.a), 1.0);
        #endif
        }
        """;

    static final String AGUA_V = CEU + LUZ + """
        layout(location = 0) in ivec4 aPos;
        layout(location = 1) in vec4 aUvLuz;
        layout(location = 2) in vec4 aCor;
        uniform mat4 uVP;
        uniform vec3 uOrigem;
        uniform vec3 uBase;
        uniform float uSurge;
        out vec3 vMundo;
        out vec3 vRel;
        out vec3 vTinta;
        out vec3 vLuz;
        out vec4 vNevoa;
        out vec3 vInfo;
        out float vCeu;
        const vec3 NORMAIS[6] = vec3[6](vec3(-1.0, 0.0, 0.0), vec3(1.0, 0.0, 0.0), vec3(0.0, -1.0, 0.0), vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, -1.0), vec3(0.0, 0.0, 1.0));
        void main() {
            vec3 p = vec3(aPos.xyz) / 1024.0;
            vec3 n = NORMAIS[(aPos.w >> 11) & 7];
            vec3 w = p + uBase;
            if (aUvLuz.y < 0.5) p.y += (sin(w.x * 0.9 + uTempo * 1.1) + sin(w.z * 1.2 + w.x * 0.3 + uTempo * 1.5)) * 0.022 - 0.03;
            vec3 rel = p + uOrigem;
            vMundo = w;
            vRel = rel;
            vTinta = aCor.rgb;
            vInfo = vec3(aUvLuz.x, aUvLuz.y, aCor.a);
            vCeu = aUvLuz.z / 255.0;
            vLuz = iluminar(rel, n, vCeu, aUvLuz.w / 255.0);
            vNevoa = neblina(rel);
            vNevoa.a = max(vNevoa.a, 1.0 - uSurge);
            gl_Position = uVP * vec4(rel, 1.0);
        }
        """;

    static final String AGUA_F = CEU + """
        uniform float uTempo;
        uniform vec3 uCorSol;
        uniform vec3 uLuzDir;
        uniform float uChuva;
        in vec3 vMundo;
        in vec3 vRel;
        in vec3 vTinta;
        in vec3 vLuz;
        in vec4 vNevoa;
        in vec3 vInfo;
        in float vCeu;
        out vec4 cor;
        float acaso(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main() {
            float dist = length(vRel);
            vec3 olho = vRel / dist;
            if (vInfo.x > 254.5) {
                vec2 q = floor(vMundo.xz * 32.0) / 32.0;
                float o = sin(q.x * 4.0 + uTempo * 1.3 + sin(q.y * 5.0 - uTempo) * 1.5) + sin(q.y * 4.4 - uTempo * 1.1 + sin(q.x * 6.0 + uTempo * 0.7) * 1.4);
                float a = acaso(floor(vMundo.xz * 32.0) + floor(uTempo * 5.0));
                vec3 c = mix(vec3(0.06, 0.34, 0.42), vec3(0.62, 1.0, 0.88), smoothstep(-1.4, 1.9, o));
                c = mix(c, vec3(1.0), step(0.985, a));
                cor = vec4(mix(c, vNevoa.rgb, vNevoa.a), 0.90);
                return;
            }
            // As ondas são calculadas em quadradinhos de 1/16 de bloco, para combinar com o resto do desenho.
            vec2 p = vMundo.xz;
            bool lateral = vInfo.y > 100.0;
            if (lateral) p = vec2(vMundo.x + vMundo.z, vMundo.y + uTempo * 1.6);
            else if (vInfo.y > 0.5) {
                float a = (vInfo.y - 1.0) / 16.0 * 6.2831853;
                p -= vec2(cos(a), sin(a)) * uTempo * 0.9;
            }
            vec2 q = floor(p * 16.0) / 16.0;
            float t = uTempo;
            vec2 g = vec2(cos(q.x * 2.1 + q.y * 1.1 + t * 1.3), cos(q.y * 2.4 - q.x * 0.9 + t * 1.1)) * 0.5
                   + vec2(cos(q.x * 5.3 - q.y * 3.1 + t * 2.3), cos(q.y * 4.7 + q.x * 3.7 - t * 2.0)) * 0.34
                   + vec2(cos(q.x * 11.0 + q.y * 7.0 - t * 3.1), cos(q.y * 12.0 - q.x * 6.0 + t * 2.7)) * 0.2;
            float suave = 1.0 / (1.0 + dist * 0.035);
            vec3 n = normalize(vec3(g.x * 0.16 * suave, 1.0, g.y * 0.16 * suave));
            bool porBaixo = olho.y > 0.0 && !lateral;
            float fundo = clamp(vInfo.z, 0.0, 1.0);
            vec3 agua = mix(vTinta * 1.18, vTinta * 0.52, smoothstep(0.0, 0.9, fundo)) * vLuz;
            float alfa = lateral ? 0.62 : mix(0.44, 0.90, smoothstep(0.0, 0.75, fundo));
            float f = pow(1.0 - clamp(abs(dot(olho, n)), 0.0, 1.0), 4.0) * 0.82 + 0.03;
            if (lateral || porBaixo) f *= 0.2;
            vec3 r = reflect(olho, n);
            r.y = abs(r.y);
            vec3 espelho = gradiente(r) * smoothstep(0.2, 1.0, vCeu);
            vec3 c = mix(agua, espelho, f);
            c += uCorSol * smoothstep(0.985, 0.998, dot(r, uLuzDir)) * 2.2 * vCeu * (1.0 - uChuva);
            c += vTinta * vLuz * max(0.0, g.x + g.y - 0.75) * 0.22;
            alfa = mix(alfa, 1.0, f);
            if (!lateral) {
                float b = vInfo.x / 254.0;
                float espuma = b + (acaso(q * 16.0) - 0.5) * 0.22 + sin(t * 1.4 + q.x * 1.7 + q.y * 1.3) * 0.10;
                if (espuma > 0.80) {
                    c = mix(c, vec3(0.94, 0.97, 0.96) * vLuz, 0.72);
                    alfa = max(alfa, 0.85);
                }
                if (uChuva > 0.05 && vCeu > 0.9) {
                    vec2 cel = floor(vMundo.xz * 2.0);
                    float quando = acaso(cel + floor(t * 1.6 + acaso(cel) * 7.0));
                    float raio = fract(t * 1.6 + acaso(cel) * 7.0) * 0.5;
                    vec2 e = floor(fract(vMundo.xz * 2.0) * 8.0) / 8.0 - 0.45;
                    if (quando < uChuva * 0.5 && abs(length(e) - raio) < 0.07) c += vec3(0.28) * vLuz * (1.0 - raio * 2.0);
                }
            } else {
                float faixa = acaso(vec2(floor(p.x * 8.0), floor(p.y * 2.0)));
                c += vLuz * step(0.80, faixa) * 0.16;
            }
            cor = vec4(mix(c, vNevoa.rgb, vNevoa.a), mix(alfa, 1.0, vNevoa.a));
        }
        """;

    static final String TELA_V = """
        out vec2 vNdc;
        void main() {
            vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
            vNdc = p;
            gl_Position = vec4(p, 1.0, 1.0);
        }
        """;

    static final String CEU_F = CEU + """
        uniform mat4 uInversa;
        uniform float uTempo, uEstrelas, uCobertura, uArco, uEncante, uFase, uGiro, uDetalhe;
        uniform vec3 uCeuLuz;
        uniform vec2 uDeriva;
        uniform sampler2D uNuvens;
        in vec2 vNdc;
        out vec4 cor;
        float acaso(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float estrela(vec3 e, vec3 onde, float tam) { return smoothstep(tam, tam * 0.35, length(e - onde)); }
        void main() {
            vec4 longe = uInversa * vec4(vNdc, 1.0, 1.0);
            vec3 d = normalize(longe.xyz / longe.w);
            if (uNevoa.z > 0.5) {
                cor = vec4(uCorNevoa, 1.0);
                return;
            }
            vec3 c = gradiente(d);
            float ex = uNevoa.w;
            if (uEstrelas > 0.01 && d.y > -0.1) {
                float s = sin(uGiro), k = cos(uGiro);
                vec3 e = vec3(d.x * k + d.y * s, d.y * k - d.x * s, d.z);
                vec3 q = e * 70.0, cel = floor(q);
                float a = acaso(cel);
                if (a > 0.962) {
                    vec3 o = vec3(acaso(cel + 1.7), acaso(cel + 5.1), acaso(cel + 9.3)) * 0.6 + 0.2;
                    float brilho = smoothstep(0.30, 0.05, length(fract(q) - o)) * (0.45 + 0.55 * acaso(cel + 3.3));
                    brilho *= 0.75 + 0.25 * sin(uTempo * (2.0 + a * 4.0) + a * 90.0);
                    c += mix(vec3(1.0, 0.86, 0.70), vec3(0.72, 0.84, 1.0), acaso(cel + 2.2)) * brilho * uEstrelas * ex * smoothstep(-0.1, 0.15, d.y);
                }
                // Cruzeiro do Sul
                float cz = estrela(e, vec3(-0.300, -0.560, 0.772), 0.0085) + estrela(e, vec3(-0.246, -0.442, 0.863), 0.0070)
                         + estrela(e, vec3(-0.330, -0.478, 0.814), 0.0075) + estrela(e, vec3(-0.215, -0.512, 0.832), 0.0062) + estrela(e, vec3(-0.238, -0.540, 0.807), 0.0040);
                c += vec3(0.90, 0.95, 1.0) * cz * uEstrelas * ex;
                float faixa = 1.0 - abs(dot(e, normalize(vec3(0.6, 0.35, 0.72)))) * 3.2;
                if (faixa > 0.0) c += vec3(0.075, 0.080, 0.125) * faixa * (0.55 + 0.45 * sin(e.x * 17.0 + sin(e.y * 13.0) * 2.0)) * uEstrelas * ex;
            }
            if (uEncante > 0.5) {
                float o = sin(d.x * 5.0 + uTempo * 0.12 + sin(d.z * 4.0 + uTempo * 0.09) * 1.6);
                float faixa = smoothstep(0.55, 1.0, o) * smoothstep(0.02, 0.35, d.y);
                c += mix(vec3(0.10, 0.62, 0.52), vec3(0.62, 0.25, 0.80), 0.5 + 0.5 * sin(d.z * 6.0)) * faixa * 0.38;
            } else {
                // Sol em xilogravura: disco e dentes de raio
                float cs = dot(d, uSol);
                if (cs > 0.97) {
                    vec3 r = normalize(cross(uSol, vec3(0.0, 0.0, 1.0))), u = cross(r, uSol);
                    vec2 q = vec2(dot(d, r), dot(d, u)) * 22.0;
                    float raio = length(q), ang = atan(q.y, q.x) * 2.5464791;
                    float dente = abs(fract(ang) - 0.5) * 2.0;
                    float liso = fwidth(raio) * 0.9 + 0.001;
                    float disco = smoothstep(1.0 + liso, 1.0 - liso, raio);
                    float raios = smoothstep(liso, -liso, raio - mix(2.05, 1.42, step(0.5, fract(ang * 0.5))) + dente * 0.72) * step(1.18, raio);
                    vec3 quente = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.95, 0.78), clamp(uSol.y * 3.0, 0.0, 1.0));
                    c = mix(c, quente * 1.15, max(disco, raios * 0.85) * (1.0 - smoothstep(0.5, 0.95, uCobertura)) * ex * smoothstep(-0.06, 0.02, d.y));
                }
                float cl = -cs;
                if (cl > 0.985) {
                    vec3 r = normalize(cross(uSol, vec3(0.0, 0.0, 1.0))), u = cross(r, uSol);
                    vec2 q = vec2(dot(d, r), dot(d, u)) * 17.0;
                    q = (floor(q * 9.0) + 0.5) / 9.0;
                    float raio = length(q);
                    if (raio < 1.0) {
                        float fase = cos(uFase * 0.7853982), lim = sqrt(max(0.0, 1.0 - q.y * q.y)) * fase;
                        float lado = uFase < 4.0 ? q.x : -q.x;
                        float claro = lado > -lim ? 1.0 : 0.0;
                        float cratera = step(0.72, fract(sin(dot(floor(q * 4.5), vec2(12.9, 78.2))) * 437.5));
                        vec3 lua = mix(vec3(0.05, 0.06, 0.10), vec3(0.93, 0.93, 0.86) - cratera * 0.14, claro);
                        c = mix(c, lua, (claro * 0.92 + 0.08) * uEstrelas * ex);
                    } else if (raio < 2.2) {
                        c += vec3(0.10, 0.12, 0.17) * (2.2 - raio) * uEstrelas * ex * 0.4;
                    }
                }
                if (uArco > 0.01 && d.y > -0.02) {
                    float a = degrees(acos(clamp(-cs, -1.0, 1.0)));
                    float t = (a - 38.5) / 4.6;
                    if (t > 0.0 && t < 1.0) {
                        float matiz = 0.77 * (1.0 - clamp((t - 0.14) / 0.72, 0.0, 1.0));
                        vec3 arco = clamp(abs(fract(vec3(matiz) + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
                        c = mix(c, arco * vec3(1.0, 0.92, 1.0), smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.8, t) * 0.46 * uArco * smoothstep(-0.02, 0.12, d.y));
                    }
                }
                // Nuvens de blocos: o raio atravessa a camada de célula em célula, como quem anda numa grade
                if (uDetalhe > 0.5 && d.y > 0.03) {
                    float some = smoothstep(0.03, 0.15, d.y);
                    vec2 p = d.xz / d.y * 7.0 + uDeriva * 128.0, fim = d.xz / d.y * 0.62;
                    vec2 cel = floor(p), sinal = sign(d.xz), inv = 1.0 / max(abs(fim), vec2(0.0001));
                    vec2 prox = (sinal * (cel - p) + sinal * 0.5 + 0.5) * inv;
                    float corte = 1.0 - uCobertura, lado = 0.0, t = 0.0;
                    for (int i = 0; i < 9; i++) {
                        if (texture(uNuvens, (cel + 0.5) / 128.0).r > corte) {
                            float claro = lado < 0.5 ? 0.98 : lado < 1.5 ? 1.30 : 1.18;
                            vec3 nuvem = uCeuLuz * claro * 1.22 + uBrilho * (0.10 + 0.30 * pow(max(cs, 0.0), 3.0));
                            c = mix(c, nuvem * ex, some * 0.86);
                            break;
                        }
                        if (prox.x < prox.y) { t = prox.x; prox.x += inv.x; cel.x += sinal.x; lado = 1.0; }
                        else { t = prox.y; prox.y += inv.y; cel.y += sinal.y; lado = 2.0; }
                        if (t > 1.0) break;
                    }
                }
            }
            cor = vec4(c, 1.0);
        }
        """;

    /** Copia a imagem para a tela com os efeitos de borda: dor, água nos olhos, sono. */
    static final String FINAL_F = """
        uniform sampler2D uImagem;
        uniform vec4 uBorda;
        uniform vec4 uVeu;
        uniform float uOnda, uTempo;
        in vec2 vNdc;
        out vec4 cor;
        void main() {
            vec2 uv = vNdc * 0.5 + 0.5;
            if (uOnda > 0.0) uv += vec2(sin(uv.y * 22.0 + uTempo * 2.2), cos(uv.x * 18.0 + uTempo * 1.8)) * 0.0028 * uOnda;
            vec3 c = texture(uImagem, uv).rgb;
            // Leve contraste e saturação
            float l = dot(c, vec3(0.30, 0.59, 0.11));
            c = mix(vec3(l), c, 1.09);
            c = clamp(c, 0.0, 1.0);
            c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
            float b = dot(vNdc, vNdc);
            c *= 1.0 - b * 0.055;
            c = mix(c, uBorda.rgb, uBorda.a * smoothstep(0.35, 1.9, b));
            c = mix(c, uVeu.rgb, uVeu.a);
            c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 200.0;
            cor = vec4(c, 1.0);
        }
        """;

    static final String SOMBRA_V = """
        layout(location = 0) in ivec4 aPos;
        layout(location = 1) in vec4 aUvLuz;
        uniform mat4 uVP;
        uniform vec3 uOrigem;
        out vec3 vUv;
        void main() {
            vUv = vec3(aUvLuz.xy / 32.0, float(aPos.w & 511));
            gl_Position = uVP * vec4(vec3(aPos.xyz) / 1024.0 + uOrigem, 1.0);
        }
        """;

    static final String SOMBRA_F = """
        #ifdef RECORTE
        uniform sampler2DArray uTex;
        in vec3 vUv;
        #endif
        void main() {
        #ifdef RECORTE
            if (texture(uTex, vUv).a < 0.5) discard;
        #endif
        }
        """;

    static final String MODELO_V = CEU + LUZ + """
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec2 aUv;
        layout(location = 2) in vec4 aCor;
        layout(location = 3) in vec4 aNormal;
        layout(location = 4) in vec2 aInfo;
        uniform mat4 uVP;
        uniform mat4 uPecas[28];
        uniform vec2 uLuzAqui;
        out vec3 vUv;
        out vec3 vCor;
        out vec4 vNevoa;
        void main() {
            mat4 p = uPecas[int(aInfo.x + 0.5)];
            vec3 rel = (p * vec4(aPos, 1.0)).xyz;
            vec3 n = normalize(mat3(p) * aNormal.xyz);
            vUv = vec3(aUv, aInfo.y);
            vCor = aCor.rgb * (aNormal.w > 0.5 ? vec3(1.08) : iluminar(rel, n, uLuzAqui.x, uLuzAqui.y));
            vNevoa = neblina(rel);
            gl_Position = uVP * vec4(rel, 1.0);
        }
        """;

    static final String MODELO_F = """
        uniform sampler2DArray uTex;
        uniform vec4 uSobre;
        uniform float uSome;
        in vec3 vUv;
        in vec3 vCor;
        in vec4 vNevoa;
        out vec4 cor;
        void main() {
            vec4 t = texture(uTex, vUv);
            if (t.a < 0.5) discard;
            if (uSome > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy / 2.0), vec2(12.9898, 78.233))) * 43758.5453) < uSome) discard;
            vec3 c = mix(t.rgb * vCor, uSobre.rgb, uSobre.a);
            cor = vec4(mix(c, vNevoa.rgb, vNevoa.a), 1.0);
        }
        """;

    static final String LOTE_V = CEU + LUZ + """
        layout(location = 0) in vec3 aPos;
        layout(location = 1) in vec2 aUv;
        layout(location = 2) in vec4 aCor;
        layout(location = 3) in vec4 aInfo;
        uniform mat4 uVP;
        out vec3 vUv;
        out vec4 vCor;
        out vec4 vNevoa;
        void main() {
            vUv = vec3(aUv, aInfo.z);
            bool brilha = aInfo.w > 0.5;
            vec3 l = brilha ? vec3(1.12) : iluminar(aPos, vec3(0.0, 1.0, 0.0), aInfo.x / 255.0, aInfo.y / 255.0);
            vCor = vec4(aCor.rgb * l, aCor.a);
            vNevoa = neblina(aPos);
            // O que tem luz própria atravessa a névoa: fogos, faíscas, raios e vaga-lumes.
            if (brilha) vNevoa.a *= 0.25;
            gl_Position = uVP * vec4(aPos, 1.0);
        }
        """;

    static final String LOTE_F = """
        uniform sampler2DArray uTex;
        in vec3 vUv;
        in vec4 vCor;
        in vec4 vNevoa;
        out vec4 cor;
        void main() {
            vec4 t = texture(uTex, vUv);
            float a = t.a * vCor.a;
            if (a < 0.02) discard;
            cor = vec4(mix(t.rgb * vCor.rgb, vNevoa.rgb, vNevoa.a), a);
        }
        """;
}
