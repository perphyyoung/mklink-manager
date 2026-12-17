$ErrorActionPreference = 'Stop'

function Test-IsAdmin {
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = New-Object Security.Principal.WindowsPrincipal($identity)
        return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch {
        return $false
    }
}

function Test-IsReparsePoint {
    param($Item)
    if ($null -eq $Item) { return $false }
    return [bool]($Item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

function Get-LinkTargetPath {
    param($Item)
    if ($null -eq $Item) { return $null }
    $targets = @($Item.Target)
    if ($targets.Count -eq 0) { return $null }
    $t = [string]$targets[0]
    if ([string]::IsNullOrWhiteSpace($t)) { return $null }

    if ($t.StartsWith('\\?\UNC\', [StringComparison]::OrdinalIgnoreCase)) {
        $t = '\\' + $t.Substring(8)
    } elseif ($t.StartsWith('\\?\', [StringComparison]::OrdinalIgnoreCase)) {
        $t = $t.Substring(4)
    } elseif ($t.StartsWith('\??\UNC\', [StringComparison]::OrdinalIgnoreCase)) {
        $t = '\\' + $t.Substring(8)
    } elseif ($t.StartsWith('\??\', [StringComparison]::OrdinalIgnoreCase)) {
        $t = $t.Substring(4)
    } elseif ($t.StartsWith('UNC\', [StringComparison]::OrdinalIgnoreCase)) {
        $t = '\\' + $t.Substring(4)
    }

    if (-not [IO.Path]::IsPathRooted($t)) {
        try {
            $parent = [IO.Path]::GetDirectoryName($Item.FullName)
            $t = [IO.Path]::GetFullPath([IO.Path]::Combine($parent, $t))
        } catch { }
    }
    return $t
}

function Test-TargetChainExists {
    param([string]$Path)
    for ($depth = 0; $depth -lt 16; $depth++) {
        $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
        if ($null -eq $item) { return $false }
        if (-not (Test-IsReparsePoint $item)) { return $true }

        $linkType = [string]$item.LinkType
        if ($linkType -notin @('SymbolicLink', 'Junction')) {
            return $true
        }

        $next = Get-LinkTargetPath $item
        if ([string]::IsNullOrWhiteSpace($next)) { return $false }
        $Path = $next
    }
    return $false
}

function Resolve-TargetChain {
    param([string]$Path)
    for ($depth = 0; $depth -lt 16; $depth++) {
        $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
        if ($null -eq $item) { return $Path }
        if (-not (Test-IsReparsePoint $item)) { return $item.FullName }

        $linkType = [string]$item.LinkType
        if ($linkType -notin @('SymbolicLink', 'Junction')) { return $item.FullName }

        $next = Get-LinkTargetPath $item
        if ([string]::IsNullOrWhiteSpace($next)) { return $item.FullName }
        $Path = $next
    }
    return $Path
}

function Get-LinkState {
    param($Record)
    $linkPath = [string]$Record.targetPath
    if ([string]::IsNullOrWhiteSpace($linkPath)) {
        return [pscustomobject]@{
            code = 'Invalid'; message = '记录里没有 Target 路径。'; actualTarget = ''
            detectedKind = $null; detectedType = $null
        }
    }

    $item = Get-Item -LiteralPath $linkPath -Force -ErrorAction SilentlyContinue
    if ($null -eq $item) {
        return [pscustomobject]@{
            code = 'Missing'; message = '链接路径已不存在。'; actualTarget = ''
            detectedKind = $null; detectedType = $null
        }
    }

    $detectedType = if ($item.PSIsContainer) { 'Directory' } else { 'File' }
    $linkType = [string]$item.LinkType
    $detectedKind = if ($linkType -eq 'Junction' -or $linkType -eq 'SymbolicLink') { $linkType } else { $null }

    if (-not (Test-IsReparsePoint $item)) {
        return [pscustomobject]@{
            code = 'NotLink'; message = '该路径现在是普通文件/文件夹，不是重解析点。工具不会删除它。'
            actualTarget = ''; detectedKind = $null; detectedType = $detectedType
        }
    }

    $actual = Get-LinkTargetPath $item
    if ([string]::IsNullOrWhiteSpace($actual)) {
        return [pscustomobject]@{
            code = 'BadLink'; message = '无法读取链接目标。'; actualTarget = ''
            detectedKind = $detectedKind; detectedType = $detectedType
        }
    }

    if (-not (Test-TargetChainExists $actual)) {
        return [pscustomobject]@{
            code = 'Broken'
            message = "Source（或其链接目标）已不存在：`n$actual"
            actualTarget = $actual; detectedKind = $detectedKind; detectedType = $detectedType
        }
    }

    $recorded = [string]$Record.sourcePath
    if (-not [string]::IsNullOrWhiteSpace($recorded)) {
        $a = $actual.TrimEnd('\')
        $r = $recorded.TrimEnd('\')
        if (-not [string]::Equals($a, $r, [StringComparison]::OrdinalIgnoreCase)) {
            return [pscustomobject]@{
                code = 'Mismatch'
                message = "链接实际指向：`n$actual`n`n记录中的 Source：`n$recorded`n`n链接仍可使用，但记录已过期。"
                actualTarget = $actual; detectedKind = $detectedKind; detectedType = $detectedType
            }
        }
    }

    return [pscustomobject]@{
        code = 'Ok'; message = ''; actualTarget = $actual
        detectedKind = $detectedKind; detectedType = $detectedType
    }
}

function Get-InputFullPath {
    param([string]$Path, [string]$FieldName = '路径')
    if ([string]::IsNullOrWhiteSpace($Path)) { throw "$FieldName 不能为空。" }
    $p = $Path.Trim()
    if ($p.Length -ge 2 -and $p.StartsWith('"') -and $p.EndsWith('"')) {
        $p = $p.Substring(1, $p.Length - 2).Trim()
    }
    $p = [Environment]::ExpandEnvironmentVariables($p)
    if ($p -notmatch '^(?:[A-Za-z]:[\\/]|[/\\]{2})') {
        throw "$FieldName 必须是完整路径（例如 C:\Folder 或 \\server\share）。"
    }
    try { $p = [IO.Path]::GetFullPath($p) }
    catch { throw "$FieldName 格式无效：$Path" }
    return $p
}

function Get-ExistingItem {
    param([string]$Path, [string]$FieldName = '路径')
    $p = Get-InputFullPath -Path $Path -FieldName $FieldName
    try {
        return (Get-Item -LiteralPath $p -Force -ErrorAction Stop)
    } catch {
        throw "$FieldName 不存在或无法访问：`n$p"
    }
}

function Remove-TrailingSeparator {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $Path }
    $root = [IO.Path]::GetPathRoot($Path)
    if (-not [string]::IsNullOrWhiteSpace($root) -and $Path.Length -le $root.Length) { return $Path }
    return $Path.TrimEnd('\', '/')
}

function Assert-ValidLinkName {
    param([string]$Name)
    if ([string]::IsNullOrWhiteSpace($Name)) { throw '链接名称不能为空。' }
    if ($Name -ne $Name.Trim()) { throw '链接名称前后不能有空格。' }
    if ($Name -match '[\\/:*?"<>|]') { throw '链接名称不能包含这些字符：\ / : * ? " < > |' }
    if ($Name -eq '.' -or $Name -eq '..') { throw '链接名称不能是 . 或 ..' }
    if ($Name.EndsWith('.')) { throw '链接名称不能以句点结尾。' }
    if ($Name -match '[\x00-\x1f]') { throw '链接名称不能包含控制字符。' }

    $base = ($Name -split '\.')[0].ToUpperInvariant()
    $reserved = @('CON', 'PRN', 'AUX', 'NUL',
        'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
        'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9')
    if ($reserved -contains $base) { throw "链接名称不能使用系统保留名：$base" }
}

function Test-NetworkPath {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $false }
    if ($Path.StartsWith('\\')) { return $true }
    try {
        $root = [IO.Path]::GetPathRoot($Path)
        if ([string]::IsNullOrWhiteSpace($root)) { return $false }
        $drive = New-Object System.IO.DriveInfo($root)
        return ($drive.DriveType -eq [IO.DriveType]::Network)
    } catch { return $false }
}

function Get-CloudProvider {
    param([string]$Path)
    if ([string]::IsNullOrWhiteSpace($Path)) { return $null }
    if ($env:OneDrive -and $Path.StartsWith($env:OneDrive, [StringComparison]::OrdinalIgnoreCase)) { return 'OneDrive' }
    if ($env:OneDriveCommercial -and $Path.StartsWith($env:OneDriveCommercial, [StringComparison]::OrdinalIgnoreCase)) { return 'OneDrive' }
    if ($env:OneDriveConsumer -and $Path.StartsWith($env:OneDriveConsumer, [StringComparison]::OrdinalIgnoreCase)) { return 'OneDrive' }

    $markers = @(
        @{ Name = 'OneDrive';     Pattern = '\OneDrive' },
        @{ Name = 'Dropbox';      Pattern = '\Dropbox' },
        @{ Name = 'Google Drive'; Pattern = '\Google Drive' },
        @{ Name = 'iCloud';       Pattern = '\iCloudDrive' },
        @{ Name = '坚果云';       Pattern = '\Nutstore' },
        @{ Name = '坚果云';       Pattern = '坚果云' },
        @{ Name = '百度网盘';     Pattern = '\BaiduNetdisk' },
        @{ Name = '百度网盘';     Pattern = '百度网盘' },
        @{ Name = 'MEGA';         Pattern = '\MEGA' }
    )
    foreach ($m in $markers) {
        if ($Path -like ('*' + $m.Pattern + '*')) { return $m.Name }
    }
    return $null
}

function Assert-LinkLocationSupported {
    param([string]$ParentPath)
    if (Test-NetworkPath $ParentPath) {
        throw "Target 不能放在网络共享或映射的网络驱动器上。`n请选择本地 NTFS 文件夹。"
    }
    $format = $null
    try {
        $root = [IO.Path]::GetPathRoot($ParentPath)
        if (-not [string]::IsNullOrWhiteSpace($root)) {
            $drive = New-Object System.IO.DriveInfo($root)
            $format = $drive.DriveFormat
        }
    } catch { }
    if (-not [string]::IsNullOrWhiteSpace($format) -and ($format -notin @('NTFS', 'ReFS'))) {
        throw "Target 所在磁盘是 $format，不支持软链接/目录联接。`n请选择本地 NTFS 磁盘。"
    }
}

function Resolve-LinkKindChoice {
    param([string]$Choice, [bool]$IsDirectory, [string]$SourcePath)
    switch ($Choice) {
        'auto' {
            if ($IsDirectory) {
                if (Test-NetworkPath $SourcePath) { return 'SymbolicLink' }
                return 'Junction'
            }
            return 'SymbolicLink'
        }
        'Junction' {
            if (-not $IsDirectory) { throw 'Junction 只能用于文件夹。' }
            if (Test-NetworkPath $SourcePath) { throw 'Junction 不能指向网络路径，请改用目录符号链接。' }
            return 'Junction'
        }
        'SymbolicLink' {
            return 'SymbolicLink'
        }
        default { throw '无效的链接类型。' }
    }
}

function Get-SafeRemovableLink {
    param([string]$Path)
    $item = Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    if ($null -eq $item) { return $null }
    if (-not (Test-IsReparsePoint $item)) {
        throw '安全保护：该路径不是重解析点，已拒绝删除。请手动确认后再处理。'
    }
    $linkType = [string]$item.LinkType
    if ($linkType -notin @('SymbolicLink', 'Junction')) {
        throw "安全保护：该路径不是符号链接/目录联接（LinkType=$linkType），工具不会删除它。可能是云占位符或其他重解析点。"
    }
    if (@($item.Target).Count -eq 0) {
        throw '安全保护：该重解析点没有可读取的链接目标，已拒绝删除。可能是云占位符或其他重解析点。'
    }
    return $item
}

function Remove-ReparsePoint {
    param([string]$FullPath)
    $item = Get-SafeRemovableLink -Path $FullPath
    if ($null -eq $item) { return 'missing' }
    $isDir = [bool]($item.Attributes -band [IO.FileAttributes]::Directory)
    if ($isDir) {
        [IO.Directory]::Delete($FullPath, $false)
    } else {
        [IO.File]::Delete($FullPath)
    }
    $left = Get-Item -LiteralPath $FullPath -Force -ErrorAction SilentlyContinue
    if ($null -ne $left) { throw '删除后链接仍然存在，请检查权限。' }
    return 'deleted'
}

function New-LinkAt {
    param([string]$TargetPath, [string]$SourcePath, [string]$Kind)
    if ($Kind -eq 'Junction') {
        New-Item -ItemType Junction -Path $TargetPath -Target $SourcePath -ErrorAction Stop | Out-Null
    } else {
        New-Item -ItemType SymbolicLink -Path $TargetPath -Target $SourcePath -ErrorAction Stop | Out-Null
    }
    $item = Get-Item -LiteralPath $TargetPath -Force -ErrorAction Stop
    if (-not (Test-IsReparsePoint $item)) {
        throw '创建后校验失败：新路径不是重解析点。'
    }
}

function Invoke-CreateCheck {
    param(
        [string]$SourcePath,
        [string]$TargetPath,
        [string]$Kind,
        [string]$AllowExistingTargetPath = ''
    )
    $errors = @()
    $warnings = @()
    $resolvedKind = $null
    $sourceType = $null
    $srcPath = $null
    $srcItem = $null
    $tgtPath = $null
    $parentPath = $null
    $admin = Test-IsAdmin

    try {
        $srcItem = Get-ExistingItem -Path $SourcePath -FieldName 'Source'
        $srcPath = $srcItem.FullName
    } catch {
        $errors += $_.Exception.Message
    }

    try {
        $rawTarget = Get-InputFullPath -Path $TargetPath -FieldName 'Target'
        $tgtPath = Remove-TrailingSeparator $rawTarget
        $parentPath = [IO.Path]::GetDirectoryName($tgtPath)
        if ([string]::IsNullOrWhiteSpace($parentPath)) {
            throw 'Target 路径无效。'
        }
        $leaf = [IO.Path]::GetFileName($tgtPath)
        Assert-ValidLinkName -Name $leaf
        if ($tgtPath.Length -gt 259) {
            throw "Target 路径太长（$($tgtPath.Length) 个字符，超过 259）。请缩短名称或换一个父文件夹。"
        }
    } catch {
        $errors += $_.Exception.Message
    }

    $parentItem = $null
    if ($null -ne $parentPath) {
        try {
            $parentItem = Get-ExistingItem -Path $parentPath -FieldName 'Target 的父文件夹'
            if (-not $parentItem.PSIsContainer) {
                throw 'Target 的父路径必须是文件夹。'
            }
        } catch {
            $errors += $_.Exception.Message
            $parentItem = $null
        }
    }

    if ($null -ne $tgtPath) {
        $isExistingSelf = $false
        if (-not [string]::IsNullOrWhiteSpace($AllowExistingTargetPath)) {
            try {
                $allowPath = Remove-TrailingSeparator (Get-InputFullPath -Path $AllowExistingTargetPath -FieldName '原 Target')
                if ([string]::Equals($tgtPath, $allowPath, [StringComparison]::OrdinalIgnoreCase)) {
                    $isExistingSelf = $true
                }
            } catch {
                $isExistingSelf = $false
            }
        }
        if (-not $isExistingSelf) {
            $existing = Get-Item -LiteralPath $tgtPath -Force -ErrorAction SilentlyContinue
            if ($null -ne $existing) {
                $errors += "Target 已存在：`n$tgtPath`n请换一个链接名称，或先删除旧链接。"
            }
        }
    }

    if ($null -ne $srcItem) {
        $isDir = [bool]$srcItem.PSIsContainer
        $sourceType = if ($isDir) { 'Directory' } else { 'File' }
        try {
            $resolvedKind = Resolve-LinkKindChoice -Choice $Kind -IsDirectory $isDir -SourcePath $srcPath
        } catch {
            $errors += $_.Exception.Message
        }
    }

    if ($null -ne $parentItem) {
        $resolvedParent = Resolve-TargetChain $parentPath
        try {
            Assert-LinkLocationSupported -ParentPath $resolvedParent
        } catch {
            $errors += $_.Exception.Message
        }
        if ($null -ne $srcItem -and $sourceType -eq 'Directory' -and $null -ne $tgtPath) {
            $srcFull = (Resolve-TargetChain $srcPath).TrimEnd('\')
            $leaf = [IO.Path]::GetFileName($tgtPath)
            $linkFull = [IO.Path]::Combine($resolvedParent, $leaf).TrimEnd('\')
            if ([string]::Equals($srcFull, $linkFull, [StringComparison]::OrdinalIgnoreCase)) {
                $errors += 'Target 不能和 Source 相同。'
            } elseif ($linkFull.StartsWith($srcFull + '\', [StringComparison]::OrdinalIgnoreCase)) {
                $errors += 'Target 不能放在 Source 文件夹内部（会造成循环链接）。'
            }
        }
    }

    if ($errors.Count -eq 0 -and $null -ne $resolvedKind) {
        if ($resolvedKind -eq 'SymbolicLink' -and -not $admin) {
            $warnings += [pscustomobject]@{
                code = 'requires-admin'
                message = "当前没有管理员权限，创建符号链接可能失败（除非已开启 Windows 开发者模式）。`n`n文件夹可以改用 Junction（不需要管理员）；文件链接则必须以管理员身份运行。"
            }
        }
        $cloud = Get-CloudProvider $srcPath
        if ([string]::IsNullOrWhiteSpace($cloud) -and $null -ne $tgtPath) {
            $cloud = Get-CloudProvider $tgtPath
        }
        if (-not [string]::IsNullOrWhiteSpace($cloud)) {
            $warnings += [pscustomobject]@{
                code = 'cloud-sync'
                message = "检测到路径位于 $cloud 同步目录。`n`n同步盘可能不保留软链接，导致链接失效或变成普通文件。`n建议把 Source 和 Target 都放在本地非同步目录。"
            }
        }
        if ($null -ne $srcPath -and (Test-NetworkPath $srcPath)) {
            $warnings += [pscustomobject]@{
                code = 'network-source'
                message = "Source 位于网络路径。`n`n资源管理器对指向网络路径的符号链接支持有限，可能无法双击打开。`n建议直接使用 UNC 路径（\\server\share），或把 Source 放到本地。"
            }
        }
    }

    return [pscustomobject]@{
        ok = ($errors.Count -eq 0)
        errors = @($errors)
        warnings = @($warnings)
        resolvedKind = $resolvedKind
        sourceType = $sourceType
        sourcePath = $srcPath
        targetPath = $tgtPath
    }
}

function Invoke-UpdateCheck {
    param([string]$SourcePath, [string]$TargetPath, [string]$Kind, [string]$OldTargetPath)
    $check = Invoke-CreateCheck -SourcePath $SourcePath -TargetPath $TargetPath -Kind $Kind -AllowExistingTargetPath $OldTargetPath
    $errors = @($check.errors)
    if (-not [string]::IsNullOrWhiteSpace($OldTargetPath)) {
        try {
            $oldPath = Remove-TrailingSeparator (Get-InputFullPath -Path $OldTargetPath -FieldName '原 Target')
            $null = Get-SafeRemovableLink -Path $oldPath
        } catch {
            $errors += $_.Exception.Message
        }
    }
    return [pscustomobject]@{
        ok = ($errors.Count -eq 0)
        errors = @($errors)
        warnings = @($check.warnings)
        resolvedKind = $check.resolvedKind
        sourceType = $check.sourceType
        sourcePath = $check.sourcePath
        targetPath = $check.targetPath
    }
}

function Write-Result {
    param($Envelope)
    $json = $Envelope | ConvertTo-Json -Depth 8 -Compress
    $bytes = [Text.Encoding]::UTF8.GetBytes($json)
    [Console]::Out.WriteLine([Convert]::ToBase64String($bytes))
}

try {
    $rawInput = [Console]::In.ReadToEnd()
    if ([string]::IsNullOrWhiteSpace($rawInput)) { throw '缺少请求数据。' }
    $requestJson = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($rawInput.Trim()))
    $req = $requestJson | ConvertFrom-Json
    $op = [string]$req.op
    $result = $null

    switch ($op) {
        'inspect' {
            $admin = Test-IsAdmin
            $results = @()
            $records = @()
            if ($null -ne $req.records) { $records = @($req.records) }
            foreach ($rec in $records) {
                if ($null -eq $rec) { continue }
                $state = $null
                try {
                    $state = Get-LinkState -Record $rec
                } catch {
                    $state = [pscustomobject]@{
                        code = 'BadLink'; message = $_.Exception.Message; actualTarget = ''
                        detectedKind = $null; detectedType = $null
                    }
                }
                $results += [pscustomobject]@{
                    id = [int]$rec.id
                    code = $state.code
                    message = $state.message
                    actualTarget = $state.actualTarget
                    detectedKind = $state.detectedKind
                    detectedType = $state.detectedType
                }
            }
            $result = [pscustomobject]@{ isAdmin = $admin; results = @($results) }
        }
        'checkCreate' {
            $check = Invoke-CreateCheck -SourcePath ([string]$req.sourcePath) -TargetPath ([string]$req.targetPath) -Kind ([string]$req.kind)
            $result = [pscustomobject]@{
                ok = $check.ok
                errors = @($check.errors)
                warnings = @($check.warnings)
                resolvedKind = $check.resolvedKind
                sourceType = $check.sourceType
                sourcePath = $check.sourcePath
                targetPath = $check.targetPath
            }
        }
        'checkUpdate' {
            $check = Invoke-UpdateCheck -SourcePath ([string]$req.sourcePath) -TargetPath ([string]$req.targetPath) -Kind ([string]$req.kind) -OldTargetPath ([string]$req.oldTargetPath)
            $result = [pscustomobject]@{
                ok = $check.ok
                errors = @($check.errors)
                warnings = @($check.warnings)
                resolvedKind = $check.resolvedKind
                sourceType = $check.sourceType
                sourcePath = $check.sourcePath
                targetPath = $check.targetPath
            }
        }
        'create' {
            $check = Invoke-CreateCheck -SourcePath ([string]$req.sourcePath) -TargetPath ([string]$req.targetPath) -Kind ([string]$req.kind)
            if (-not $check.ok) {
                throw (($check.errors) -join "`n")
            }
            $targetPath = $check.targetPath
            $sourcePath = $check.sourcePath
            $kind = $check.resolvedKind
            New-LinkAt -TargetPath $targetPath -SourcePath $sourcePath -Kind $kind
            $sourceLeafItem = Get-Item -LiteralPath $sourcePath -Force -ErrorAction Stop
            $type = if ($sourceLeafItem.PSIsContainer) { 'Directory' } else { 'File' }
            $linkState = Get-LinkState -Record ([pscustomobject]@{ sourcePath = $sourcePath; targetPath = $targetPath })
            $result = [pscustomobject]@{
                sourcePath = $sourcePath
                targetPath = $targetPath
                type = $type
                linkKind = $kind
                createTime = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
                state = $linkState.code
                message = $linkState.message
                actualTarget = $linkState.actualTarget
            }
        }
        'update' {
            $oldTargetRaw = [string]$req.oldTargetPath
            $oldSourcePath = [string]$req.oldSourcePath
            $oldKind = [string]$req.oldKind
            $check = Invoke-UpdateCheck -SourcePath ([string]$req.sourcePath) -TargetPath ([string]$req.targetPath) -Kind ([string]$req.kind) -OldTargetPath $oldTargetRaw
            if (-not $check.ok) {
                throw (($check.errors) -join "`n")
            }
            $newSource = $check.sourcePath
            $newTarget = $check.targetPath
            $newKind = $check.resolvedKind
            $oldTarget = $null
            if (-not [string]::IsNullOrWhiteSpace($oldTargetRaw)) {
                $oldTarget = Remove-TrailingSeparator (Get-InputFullPath -Path $oldTargetRaw -FieldName '原 Target')
            }
            $oldItem = $null
            if ($null -ne $oldTarget) {
                $oldItem = Get-SafeRemovableLink -Path $oldTarget
            }
            $sameTarget = ($null -ne $oldTarget) -and [string]::Equals($oldTarget, $newTarget, [StringComparison]::OrdinalIgnoreCase)
            $alreadyConsistent = $false
            if ($sameTarget -and $null -ne $oldItem) {
                $actualTarget = Get-LinkTargetPath $oldItem
                $actualKind = [string]$oldItem.LinkType
                if (-not [string]::IsNullOrWhiteSpace($actualTarget)) {
                    $actualNorm = $actualTarget.TrimEnd('\')
                    $expectedNorm = $newSource.TrimEnd('\')
                    if ([string]::Equals($actualNorm, $expectedNorm, [StringComparison]::OrdinalIgnoreCase) -and $actualKind -eq $newKind) {
                        $alreadyConsistent = $true
                    }
                }
            }
            $tempPath = $null
            $oldRemoved = $false
            $createdAtNew = $false
            try {
                if ($alreadyConsistent) {
                    # 实际链接已与期望一致，不需要改动磁盘
                } elseif ($null -eq $oldItem) {
                    New-LinkAt -TargetPath $newTarget -SourcePath $newSource -Kind $newKind
                    $createdAtNew = $true
                } elseif ($sameTarget) {
                    $parentDir = [IO.Path]::GetDirectoryName($newTarget)
                    $tempPath = [IO.Path]::Combine($parentDir, '.mkl-tmp-' + [Guid]::NewGuid().ToString('N').Substring(0, 8))
                    New-LinkAt -TargetPath $tempPath -SourcePath $newSource -Kind $newKind
                    $sourceLeafItem = Get-Item -LiteralPath $newSource -Force -ErrorAction Stop
                    $isDir = [bool]$sourceLeafItem.PSIsContainer
                    [void](Remove-ReparsePoint -FullPath $oldTarget)
                    $oldRemoved = $true
                    if ($isDir) {
                        [IO.Directory]::Move($tempPath, $newTarget)
                    } else {
                        [IO.File]::Move($tempPath, $newTarget)
                    }
                    $tempPath = $null
                    $movedItem = Get-Item -LiteralPath $newTarget -Force -ErrorAction Stop
                    if (-not (Test-IsReparsePoint $movedItem)) {
                        throw '更新后校验失败：新路径不是重解析点。'
                    }
                } else {
                    New-LinkAt -TargetPath $newTarget -SourcePath $newSource -Kind $newKind
                    $createdAtNew = $true
                    [void](Remove-ReparsePoint -FullPath $oldTarget)
                    $oldRemoved = $true
                }
            } catch {
                if ($null -ne $tempPath) {
                    try { [void](Remove-ReparsePoint -FullPath $tempPath) } catch { }
                }
                if ($createdAtNew) {
                    try { [void](Remove-ReparsePoint -FullPath $newTarget) } catch { }
                }
                if ($oldRemoved -and $null -ne $oldTarget -and -not [string]::IsNullOrWhiteSpace($oldSourcePath) -and -not [string]::IsNullOrWhiteSpace($oldKind)) {
                    try {
                        $stillThere = Get-Item -LiteralPath $oldTarget -Force -ErrorAction SilentlyContinue
                        if ($null -eq $stillThere) {
                            New-LinkAt -TargetPath $oldTarget -SourcePath $oldSourcePath -Kind $oldKind
                        }
                    } catch { }
                }
                throw
            }
            $sourceLeafItem = Get-Item -LiteralPath $newSource -Force -ErrorAction Stop
            $type = if ($sourceLeafItem.PSIsContainer) { 'Directory' } else { 'File' }
            $linkState = Get-LinkState -Record ([pscustomobject]@{ sourcePath = $newSource; targetPath = $newTarget })
            $result = [pscustomobject]@{
                sourcePath = $newSource
                targetPath = $newTarget
                type = $type
                linkKind = $newKind
                createTime = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
                state = $linkState.code
                message = $linkState.message
                actualTarget = $linkState.actualTarget
            }
        }
        'delete' {
            $targetPath = [string]$req.targetPath
            if ([string]::IsNullOrWhiteSpace($targetPath)) { throw '链接路径为空，已拒绝删除。' }
            if ($targetPath -notmatch '^(?:[A-Za-z]:[\\/]|[/\\]{2})') {
                throw "链接路径必须是完整路径，已拒绝删除：`n$targetPath"
            }
            $fullPath = [IO.Path]::GetFullPath($targetPath)
            $action = Remove-ReparsePoint -FullPath $fullPath
            $result = [pscustomobject]@{ action = $action }
        }
        'elevate' {
            $filePath = [string]$req.filePath
            $argumentString = [string]$req.arguments
            if ([string]::IsNullOrWhiteSpace($argumentString)) {
                Start-Process -FilePath $filePath -Verb RunAs -ErrorAction Stop | Out-Null
            } else {
                Start-Process -FilePath $filePath -ArgumentList $argumentString -Verb RunAs -ErrorAction Stop | Out-Null
            }
            $result = [pscustomobject]@{ started = $true }
        }
        default {
            throw "未知操作：$op"
        }
    }

    Write-Result -Envelope ([pscustomobject]@{ ok = $true; result = $result })
} catch {
    $msg = $_.Exception.Message
    $inner = $_.Exception.InnerException
    while ($null -ne $inner) {
        if (-not [string]::IsNullOrWhiteSpace($inner.Message)) { $msg = $inner.Message }
        $inner = $inner.InnerException
    }
    Write-Result -Envelope ([pscustomobject]@{ ok = $false; error = $msg })
}
