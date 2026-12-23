Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$agentScript = Join-Path $PSScriptRoot 'agent.mjs'
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { [System.Windows.Forms.MessageBox]::Show('Node.js LTS não foi encontrado. Instale a dependência indicada no README.','Prosperare Agent'); exit 1 }

$form = New-Object System.Windows.Forms.Form
$form.Text = 'Prosperare Agent Windows'
$form.Size = New-Object System.Drawing.Size(420,280)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false
$form.BackColor = [System.Drawing.Color]::White

$title = New-Object System.Windows.Forms.Label
$title.Text = 'PROSPERARE FLOW  •  Agent Windows'
$title.Font = New-Object System.Drawing.Font('Segoe UI',14,[System.Drawing.FontStyle]::Bold)
$title.Location = New-Object System.Drawing.Point(20,18); $title.AutoSize = $true
$form.Controls.Add($title)

$status = New-Object System.Windows.Forms.Label
$status.Text = 'Status: desconectado'
$status.Location = New-Object System.Drawing.Point(22,62); $status.AutoSize = $true
$form.Controls.Add($status)

$info = New-Object System.Windows.Forms.Label
$info.Text = 'Conexão somente de saída HTTPS. Nenhuma porta pública.'
$info.Location = New-Object System.Drawing.Point(22,88); $info.AutoSize = $true
$form.Controls.Add($info)

$connect = New-Object System.Windows.Forms.Button; $connect.Text = 'Conectar'; $connect.Location = New-Object System.Drawing.Point(22,135); $connect.Width = 110
$pause = New-Object System.Windows.Forms.Button; $pause.Text = 'Pausar'; $pause.Location = New-Object System.Drawing.Point(145,135); $pause.Width = 110
$disconnect = New-Object System.Windows.Forms.Button; $disconnect.Text = 'Desconectar'; $disconnect.Location = New-Object System.Drawing.Point(268,135); $disconnect.Width = 110
$form.Controls.AddRange(@($connect,$pause,$disconnect))

$recent = New-Object System.Windows.Forms.Label
$recent.Text = 'Tarefa atual: nenhuma'
$recent.Location = New-Object System.Drawing.Point(22,190); $recent.AutoSize = $true
$form.Controls.Add($recent)

$process = $null
$connect.Add_Click({ if (-not $process -or $process.HasExited) { $process = Start-Process -FilePath $node -ArgumentList @($agentScript,'run') -WindowStyle Hidden -PassThru; $status.Text = 'Status: conectado / aguardando FLOW' } })
$pause.Add_Click({ if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force; $status.Text = 'Status: pausado' } })
$disconnect.Add_Click({ if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force }; $status.Text = 'Status: desconectado' })
$form.Add_FormClosing({ if ($process -and -not $process.HasExited) { Stop-Process -Id $process.Id -Force } })
[void]$form.ShowDialog()
