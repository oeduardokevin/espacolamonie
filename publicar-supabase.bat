@echo off
setlocal
cd /d "%~dp0"

echo ===============================================
echo  Espaco Lamonie - Publicar funcoes no Supabase
echo ===============================================
echo.

echo Verificando login no Supabase...
call npx --yes supabase projects list >nul 2>&1
if errorlevel 1 (
    echo.
    echo Nao esta logado no Supabase. Vamos fazer o login agora:
    echo  1. Aperte ENTER quando pedir - o navegador vai abrir.
    echo  2. Entre na conta do Supabase onde esta o projeto do Lamonie.
    echo  3. Confirme o acesso e volte para esta janela.
    echo.
    call npx --yes supabase login
    if errorlevel 1 (
        echo.
        echo Nao foi possivel fazer login. Abra este arquivo de novo e tente outra vez.
        pause
        exit /b 1
    )
) else (
    echo Login OK.
)

echo.
echo Publicando as funcoes do Supabase...
call npx --yes supabase functions deploy manage-push google-calendar-sync create-mp-checkout public-booking public-reserve sign-contract --project-ref gxescvtfityfwmhaqddd
if errorlevel 1 (
    echo.
    echo Algo deu errado na publicacao. Copie a mensagem acima e me mande.
    pause
    exit /b 1
)

echo.
echo ===============================================
echo  Funcoes publicadas.
echo  Lembrete: o SQL de supabase\migrations\20261111120000_contract_gas_fee.sql
echo  precisa ser rodado uma vez no SQL Editor do Supabase.
echo ===============================================
pause
endlocal
