param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("pdf-to-word", "word-to-pdf", "excel-to-pdf")]
  [string]$Mode,

  [Parameter(Mandatory = $true)]
  [string]$InputPath,

  [Parameter(Mandatory = $true)]
  [string]$OutputPath
)

$ErrorActionPreference = "Stop"

$resolvedInput = (Resolve-Path -LiteralPath $InputPath).Path
$outDir = Split-Path -Parent $OutputPath
if ($outDir -and -not (Test-Path -LiteralPath $outDir)) {
  New-Item -ItemType Directory -Path $outDir -Force | Out-Null
}
$resolvedOutput = [System.IO.Path]::GetFullPath($OutputPath)

if ($Mode -eq "pdf-to-word" -or $Mode -eq "word-to-pdf") {
  if ($Mode -eq "pdf-to-word") {
    # Equivalent to checking "Don't show this message again" on Word's PDF Reflow prompt
    $wordOptsPath = "HKCU:\Software\Microsoft\Office\16.0\Word\Options"
    if (Test-Path -LiteralPath $wordOptsPath) {
      Set-ItemProperty -Path $wordOptsPath -Name "DisableConvertPdfWarning" -Value 1 -Type DWord -ErrorAction SilentlyContinue
    }
  }

  $word = $null
  $doc = $null
  try {
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    $word.ScreenUpdating = $false
    # 3 = msoAutomationSecurityForceDisable
    $word.AutomationSecurity = 3

    # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles)
    $doc = $word.Documents.Open($resolvedInput, $false, $true, $false)

    if ($Mode -eq "pdf-to-word") {
      # 16 = wdFormatXMLDocument (.docx)
      $doc.SaveAs2([ref]$resolvedOutput, [ref]16)
    } else {
      # 17 = wdExportFormatPDF (.pdf)
      $doc.ExportAsFixedFormat($resolvedOutput, 17)
    }
  }
  finally {
    if ($doc -ne $null) {
      try { $doc.Close($false) } catch {}
      try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($doc) } catch {}
    }
    if ($word -ne $null) {
      try { $word.Quit($false) } catch {}
      try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch {}
    }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
  }
}
elseif ($Mode -eq "excel-to-pdf") {
  $excel = $null
  $wb = $null
  try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $excel.ScreenUpdating = $false
    $excel.AutomationSecurity = 3

    # Open(Filename, UpdateLinks, ReadOnly)
    $wb = $excel.Workbooks.Open($resolvedInput, 0, $true)
    # 0 = xlTypePDF
    $wb.ExportAsFixedFormat(0, $resolvedOutput)
  }
  finally {
    if ($wb -ne $null) {
      try { $wb.Close($false) } catch {}
      try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) } catch {}
    }
    if ($excel -ne $null) {
      try { $excel.Quit() } catch {}
      try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) } catch {}
    }
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
  }
}

if (-not (Test-Path -LiteralPath $resolvedOutput)) {
  throw "File hasil konversi tidak terbentuk di: $resolvedOutput"
}
