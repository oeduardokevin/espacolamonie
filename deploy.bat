@echo off
setlocal
cd /d "%~dp0"

echo ===============================================
echo  Espaco Lamonie - Deploy para producao (Vercel)
echo ===============================================
echo.

echo Enviando commits para o GitHub...
git push origin main
if errorlevel 1 (
    echo.
    echo AVISO: nao foi possivel enviar para o GitHub. O deploy continua,
    echo mas rode "git push origin main" depois para nao perder o historico.
    echo.
) else (
    echo GitHub OK.
)
echo.
echo Verificando login na Vercel...
call npx vercel whoami
if errorlevel 1 (
    echo.
    echo Nao esta logado ^(ou o login expirou^). Abrindo o login da Vercel...
    echo Uma pagina vai abrir no navegador para voce confirmar.
    echo n | call npx vercel login
    if errorlevel 1 (
        echo.
        echo Nao foi possivel fazer login. Abra este arquivo de novo depois de
        echo confirmar o login no navegador, ou rode "npx vercel login" manualmente.
        pause
        exit /b 1
    )
) else (
    echo Login OK.
)

echo.
echo Iniciando deploy para producao...
echo n | call npx vercel --prod

echo.
echo ===============================================
echo  Deploy finalizado. Confira a mensagem acima:
echo  - Uma URL "https://..." significa que foi.
echo  - "Error" significa que algo deu errado - me avise.
echo ===============================================
pause
endlocal
