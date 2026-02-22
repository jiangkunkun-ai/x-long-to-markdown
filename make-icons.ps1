Add-Type -AssemblyName System.Drawing

$sizes = @(16, 48, 128)
$outDir = "icons"
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }

foreach ($sz in $sizes) {
    $bmp = New-Object System.Drawing.Bitmap($sz, $sz)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAlias

    # Background - dark
    $bgColor = [System.Drawing.Color]::FromArgb(255, 17, 17, 17)
    $bgBrush = New-Object System.Drawing.SolidBrush($bgColor)
    $g.FillRectangle($bgBrush, 0, 0, $sz, $sz)
    $bgBrush.Dispose()

    # X symbol (left half) - white lines
    $penWidth = [float]([Math]::Max(1.0, $sz * 0.1))
    $whitePen = New-Object System.Drawing.Pen([System.Drawing.Color]::White, $penWidth)
    $whitePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $whitePen.EndCap   = [System.Drawing.Drawing2D.LineCap]::Round

    $pad  = [float]($sz * 0.12)
    $xEnd = [float]($sz * 0.44)  # X ends at left half

    $g.DrawLine($whitePen, $pad, $pad, $xEnd, [float]($sz - $pad))
    $g.DrawLine($whitePen, $xEnd, $pad, $pad, [float]($sz - $pad))
    $whitePen.Dispose()

    # "MD" text (right half) - blue
    if ($sz -ge 48) {
        $fontSize = [float]([Math]::Max(6.0, $sz * 0.30))
        $font = New-Object System.Drawing.Font("Arial", $fontSize, [System.Drawing.FontStyle]::Bold)
        $blueColor = [System.Drawing.Color]::FromArgb(255, 29, 155, 240)
        $blueBrush = New-Object System.Drawing.SolidBrush($blueColor)

        $sf = New-Object System.Drawing.StringFormat
        $sf.Alignment     = [System.Drawing.StringAlignment]::Center
        $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

        $right = [float]($sz * 0.56)
        $rect = New-Object System.Drawing.RectangleF($right, 0.0, [float]($sz - $right), [float]$sz)
        $g.DrawString("MD", $font, $blueBrush, $rect, $sf)

        $font.Dispose()
        $blueBrush.Dispose()
        $sf.Dispose()
    }

    $g.Dispose()

    $outPath = Join-Path $outDir "icon${sz}.png"
    $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $bmp.Dispose()
    Write-Host "Created: $outPath"
}

Write-Host "All icons generated!"
