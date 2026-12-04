$ErrorActionPreference = "Stop"
$nombreImpresora = "POS58 Printer(2) 58mm"

try {
  $impresora = Get-CimInstance -ClassName Win32_Printer -Filter "Name = '$nombreImpresora'"
  if (-not $impresora) {
    throw "No se encontro la impresora '$nombreImpresora'. Verifica que este instalada y encendida."
  }

  $resultado = Invoke-CimMethod -InputObject $impresora -MethodName SetDefaultPrinter
  if ($resultado.ReturnValue -ne 0) {
    throw "Windows no pudo seleccionar '$nombreImpresora' como impresora predeterminada (codigo $($resultado.ReturnValue))."
  }

  $predeterminada = Get-CimInstance -ClassName Win32_Printer -Filter "Default = TRUE"
  if ($predeterminada.Name -ne $nombreImpresora) {
    throw "Windows no confirmo '$nombreImpresora' como impresora predeterminada."
  }

  Write-Output "Impresora para el POS: $($predeterminada.Name)"
}
catch {
  [Console]::Error.WriteLine($_.Exception.Message)
  exit 1
}
