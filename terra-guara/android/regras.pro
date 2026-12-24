# Sem embaralhar nomes: as mensagens de erro continuam legiveis.
-dontobfuscate
-keepattributes SourceFile,LineNumberTable

# As opcoes sao gravadas pelo nome de cada campo.
-keepclassmembers class br.terraguara.jogo.Opcoes {
    public <fields>;
}
